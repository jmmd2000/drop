import { bytesToHex, concatBytes } from "@noble/hashes/utils.js";
import { beforeAll, describe, expect, test } from "vitest";
import { splitIntoChunks } from "../format/chunks";
import { CHUNK_BYTES, decodeFrame, type ChunkFrame } from "../format/frames";
import { FileOpener, FileSealer } from "./fileChunks";
import { deriveSessionKeys } from "./sessionKeys";

const FILE_NUMBER = 3;
const file = Uint8Array.from({ length: CHUNK_BYTES * 2 + 10 }, (_, index) => index % 251);
let key: CryptoKey;

beforeAll(async () => {
  key = (await deriveSessionKeys(crypto.getRandomValues(new Uint8Array(16)))).data;
});

function decodeChunkFrame(bytes: Uint8Array<ArrayBuffer>): ChunkFrame {
  const frame = decodeFrame(bytes);
  if (frame.type !== "chunk") throw new Error("Not a chunk frame");
  return frame;
}

async function* streamOf(content: Uint8Array): AsyncGenerator<Uint8Array> {
  yield content;
}

async function sealFile(content: Uint8Array): Promise<{ frames: Uint8Array<ArrayBuffer>[]; hash: string }> {
  const sealer = new FileSealer(key, FILE_NUMBER, content.length);
  const frames: Uint8Array<ArrayBuffer>[] = [];
  for await (const chunk of splitIntoChunks(streamOf(content))) {
    frames.push(await sealer.seal(chunk));
  }
  return { frames, hash: sealer.finish() };
}

async function openFile(frames: Uint8Array<ArrayBuffer>[], fileSize = file.length, fileNumber = FILE_NUMBER): Promise<{ content: Uint8Array; hash: string }> {
  const opener = new FileOpener(key, fileNumber, fileSize);
  const chunks: Uint8Array[] = [];
  for (const frame of frames) {
    chunks.push(await opener.open(decodeChunkFrame(frame)));
  }
  return { content: concatBytes(...chunks), hash: opener.finish() };
}

async function sealThreeFrames(): Promise<[Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>]> {
  const [first, second, third] = (await sealFile(file)).frames;
  if (!first || !second || !third) throw new Error("Expected three frames");
  return [first, second, third];
}

describe("a file sent as chunks", () => {
  test.each([0, 1, CHUNK_BYTES, CHUNK_BYTES * 2, CHUNK_BYTES * 2 + 10])("arrives whole with the same hash on both sides: %i bytes", async fileSize => {
    const content = file.slice(0, fileSize);
    const sealed = await sealFile(content);
    const opened = await openFile(sealed.frames, fileSize);
    expect(opened.content).toEqual(content);
    expect(opened.hash).toBe(sealed.hash);
    const wholeFileHash = await crypto.subtle.digest("SHA-256", content);
    expect(opened.hash).toBe(bytesToHex(new Uint8Array(wholeFileHash)));
  });
});

describe("a tampered file fails", () => {
  test("when a byte changes", async () => {
    const [first, second, third] = await sealThreeFrames();
    second[100] = (second[100] ?? 0) ^ 1;
    await expect(openFile([first, second, third])).rejects.toThrow(/failed its check/);
  });

  test("when two chunks are swapped", async () => {
    const [first, second, third] = await sealThreeFrames();
    await expect(openFile([second, first, third])).rejects.toThrow(/out of order/);
  });

  test("when two chunks are swapped and renumbered", async () => {
    const [first, second, third] = await sealThreeFrames();
    first[12] = 1;
    second[12] = 0;
    await expect(openFile([second, first, third])).rejects.toThrow(/failed its check/);
  });

  test("when a chunk is repeated", async () => {
    const [first, second, third] = await sealThreeFrames();
    await expect(openFile([first, first, second, third])).rejects.toThrow(/out of order/);
  });

  test("when a chunk is missing from the middle", async () => {
    const [first, , third] = await sealThreeFrames();
    await expect(openFile([first, third])).rejects.toThrow(/out of order/);
  });

  test("when the end is missing", async () => {
    const [first, second] = await sealThreeFrames();
    await expect(openFile([first, second])).rejects.toThrow(/fewer chunks/);
  });

  test("when it is cut short and an earlier chunk is marked as the last", async () => {
    const [first, second] = await sealThreeFrames();
    second[13] = 1;
    await expect(openFile([first, second])).rejects.toThrow(/wrongly marked/);
    await expect(openFile([first, second], CHUNK_BYTES * 2)).rejects.toThrow(/failed its check/);
  });

  test("when a chunk is moved to another file", async () => {
    const { frames } = await sealFile(file);
    await expect(openFile(frames, file.length, FILE_NUMBER + 1)).rejects.toThrow(/out of order/);
    for (const frame of frames) {
      frame[4] = FILE_NUMBER + 1;
    }
    await expect(openFile(frames, file.length, FILE_NUMBER + 1)).rejects.toThrow(/failed its check/);
  });

  test("when a chunk is not the size the file needs", async () => {
    const { frames } = await sealFile(file.slice(0, 5));
    await expect(openFile(frames, 10)).rejects.toThrow(/wrong size/);
  });

  test("when a chunk follows the last one", async () => {
    const [first, second, third] = await sealThreeFrames();
    await expect(openFile([first, second, third, third])).rejects.toThrow(/more chunks/);
  });
});

describe("a file that changed size while it was sent", () => {
  test("can't be sealed as something shorter or longer", async () => {
    await expect(new FileSealer(key, 0, 10).seal(new Uint8Array(9))).rejects.toMatchObject({ code: "fileChanged" });

    const sealer = new FileSealer(key, 1, 10);
    await sealer.seal(new Uint8Array(10));
    await expect(sealer.seal(new Uint8Array(1))).rejects.toMatchObject({ code: "fileChanged" });

    const unfinished = new FileSealer(key, 2, CHUNK_BYTES + 1);
    await unfinished.seal(new Uint8Array(CHUNK_BYTES));
    expect(() => unfinished.finish()).toThrow(/smaller/);
  });
});
