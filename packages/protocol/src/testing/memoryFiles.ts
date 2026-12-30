import { concatBytes } from "@noble/hashes/utils.js";
import type { FileSource, SinkFactory } from "../session/files";

/** A file whose bytes follow a pattern, read in pieces that don't line up with chunks. */
export function createMemorySource(name: string, size: number): FileSource & { content: Uint8Array } {
  const content = Uint8Array.from({ length: size }, (_, index) => (index * 7 + name.length) % 251);
  return {
    name,
    size,
    type: "application/octet-stream",
    content,
    async *read() {
      for (let start = 0; start < size; start += 10_007) {
        yield content.subarray(start, start + 10_007);
      }
    },
  };
}

export interface StoredFile {
  name: string;
  state: "open" | "finished" | "discarded";
  chunks: Uint8Array[];
  readonly content: Uint8Array;
}

/** Keeps received files in memory, and records what the session did with each. */
export function createMemorySinks(beforeWrite: () => Promise<void> = async () => undefined): { stored: StoredFile[]; createSink: SinkFactory } {
  const stored: StoredFile[] = [];
  const createSink: SinkFactory = async file => {
    const entry: StoredFile = {
      name: file.name,
      state: "open",
      chunks: [],
      get content() {
        return concatBytes(...this.chunks);
      },
    };
    stored.push(entry);
    return {
      async write(chunk) {
        await beforeWrite();
        entry.chunks.push(chunk);
      },
      async finish() {
        entry.state = "finished";
      },
      async discard() {
        entry.state = "discarded";
        entry.chunks = [];
      },
    };
  };
  return { stored, createSink };
}
