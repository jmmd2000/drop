import { concatBytes } from "@noble/hashes/utils.js";
import { describe, expect, test } from "vitest";
import { chunkLength, countChunks, splitIntoChunks } from "./chunks";
import { CHUNK_BYTES } from "./frames";

async function* streamOf(pieces: Uint8Array[]): AsyncGenerator<Uint8Array> {
  yield* pieces;
}

async function collect(pieces: Uint8Array[]): Promise<Uint8Array[]> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of splitIntoChunks(streamOf(pieces))) {
    chunks.push(chunk);
  }
  return chunks;
}

describe("chunk sizes", () => {
  test.each([
    { fileSize: 0, lengths: [0] },
    { fileSize: 1, lengths: [1] },
    { fileSize: CHUNK_BYTES, lengths: [CHUNK_BYTES] },
    { fileSize: CHUNK_BYTES + 1, lengths: [CHUNK_BYTES, 1] },
    { fileSize: CHUNK_BYTES * 2, lengths: [CHUNK_BYTES, CHUNK_BYTES] },
  ])("a file of $fileSize bytes", async ({ fileSize, lengths }) => {
    const expected = Array.from({ length: countChunks(fileSize) }, (_, chunkNumber) => chunkLength(fileSize, chunkNumber));
    expect(expected).toEqual(lengths);

    const chunks = await collect([new Uint8Array(fileSize)]);
    expect(chunks.map(chunk => chunk.length)).toEqual(lengths);
  });
});

describe("splitting a stream", () => {
  test("keeps every byte in order, whatever size the pieces are", async () => {
    const file = Uint8Array.from({ length: CHUNK_BYTES * 2 + 500 }, (_, index) => index % 251);
    const pieces = [file.slice(0, 3), file.slice(3, 3), file.slice(3, CHUNK_BYTES + 7), file.slice(CHUNK_BYTES + 7)];

    const chunks = await collect(pieces);
    expect(chunks.map(chunk => chunk.length)).toEqual([CHUNK_BYTES, CHUNK_BYTES, 500]);
    expect(concatBytes(...chunks)).toEqual(file);
  });

  test("gives one empty chunk for an empty stream", async () => {
    expect((await collect([])).map(chunk => chunk.length)).toEqual([0]);
  });
});
