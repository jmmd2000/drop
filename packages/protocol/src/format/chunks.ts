import { CHUNK_BYTES } from "./frames";

/** How many chunks a file of this size takes. An empty file still takes one, which is empty. */
export function countChunks(fileSize: number): number {
  return Math.max(1, Math.ceil(fileSize / CHUNK_BYTES));
}

/** How many bytes of the file this chunk holds. Every chunk but the last is full. */
export function chunkLength(fileSize: number, chunkNumber: number): number {
  const isLast = chunkNumber === countChunks(fileSize) - 1;
  return isLast ? fileSize - chunkNumber * CHUNK_BYTES : CHUNK_BYTES;
}

/**
 * Cuts a stream of pieces of any size into chunks, and holds one chunk in memory at a time.
 * An empty stream gives one empty chunk.
 */
export async function* splitIntoChunks(pieces: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  let chunk = new Uint8Array(CHUNK_BYTES);
  let filled = 0;
  let isEmpty = true;

  for await (const piece of pieces) {
    let taken = 0;
    while (taken < piece.length) {
      const part = piece.subarray(taken, taken + CHUNK_BYTES - filled);
      chunk.set(part, filled);
      taken += part.length;
      filled += part.length;
      if (filled === CHUNK_BYTES) {
        yield chunk;
        isEmpty = false;
        chunk = new Uint8Array(CHUNK_BYTES);
        filled = 0;
      }
    }
  }

  if (filled > 0 || isEmpty) {
    yield chunk.slice(0, filled);
  }
}
