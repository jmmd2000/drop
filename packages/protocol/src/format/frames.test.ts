import { describe, expect, test } from "vitest";
import { AES_GCM_TAG_BYTES, CHUNK_BYTES, decodeFrame, encodeChunkFrame, encodeControlFrame, MAX_CONTROL_JSON_BYTES, MAX_FRAME_BYTES } from "./frames";

describe("control frames", () => {
  const ciphertext = new Uint8Array(AES_GCM_TAG_BYTES + 3).fill(7);

  test("lay out the type byte, then the counter big-endian, then the ciphertext", () => {
    const frame = encodeControlFrame(258, ciphertext);
    expect(Array.from(frame.subarray(0, 9))).toEqual([1, 0, 0, 0, 0, 0, 0, 1, 2]);
    expect(frame.subarray(9)).toEqual(ciphertext);
  });

  test("decode back to the same counter and ciphertext", () => {
    const decoded = decodeFrame(encodeControlFrame(5, ciphertext));
    expect(decoded).toEqual({ type: "control", counter: 5, ciphertext });
  });

  test("accept the largest allowed message and refuse one byte more", () => {
    const largest = new Uint8Array(MAX_CONTROL_JSON_BYTES + AES_GCM_TAG_BYTES);
    expect(decodeFrame(encodeControlFrame(0, largest)).ciphertext.length).toBe(largest.length);
    const tooLarge = new Uint8Array(largest.length + 1);
    expect(() => decodeFrame(encodeControlFrame(0, tooLarge))).toThrow(/too big/);
  });

  test("refuse a frame too short to hold a counter and a tag", () => {
    expect(() => decodeFrame(encodeControlFrame(0, new Uint8Array(AES_GCM_TAG_BYTES - 1)))).toThrow(/too short/);
  });

  test("refuse an empty frame and an unknown type", () => {
    expect(() => decodeFrame(new Uint8Array(0))).toThrow(/Unknown frame type/);
    expect(() => decodeFrame(Uint8Array.of(99, 0, 0))).toThrow(/Unknown frame type/);
  });
});

describe("chunk frames", () => {
  const position = { fileNumber: 258, chunkNumber: 3, isLast: true };
  const ciphertext = new Uint8Array(AES_GCM_TAG_BYTES + 3).fill(7);

  test("lay out the type byte, the file number, the chunk number, the last-chunk byte, then the ciphertext", () => {
    const frame = encodeChunkFrame(position, ciphertext);
    expect(Array.from(frame.subarray(0, 14))).toEqual([2, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 3, 1]);
    expect(frame.subarray(14)).toEqual(ciphertext);
  });

  test("decode back to the same position and ciphertext", () => {
    expect(decodeFrame(encodeChunkFrame(position, ciphertext))).toEqual({ type: "chunk", position, ciphertext });
  });

  test("hold a full chunk in 64,030 bytes and refuse one byte more", () => {
    const fullFrame = encodeChunkFrame(position, new Uint8Array(CHUNK_BYTES + AES_GCM_TAG_BYTES));
    expect(fullFrame.length).toBe(64_030);
    expect(MAX_FRAME_BYTES).toBe(64_030);
    expect(decodeFrame(fullFrame).ciphertext.length).toBe(CHUNK_BYTES + AES_GCM_TAG_BYTES);
    expect(() => decodeFrame(encodeChunkFrame(position, new Uint8Array(CHUNK_BYTES + AES_GCM_TAG_BYTES + 1)))).toThrow(/too big/);
  });

  test("refuse a frame too short to hold a position and a tag", () => {
    expect(() => decodeFrame(encodeChunkFrame(position, new Uint8Array(AES_GCM_TAG_BYTES - 1)))).toThrow(/too short/);
  });

  test("refuse a last-chunk byte other than 0 or 1", () => {
    const frame = encodeChunkFrame(position, ciphertext);
    frame[13] = 2;
    expect(() => decodeFrame(frame)).toThrow(/not 0 or 1/);
  });
});
