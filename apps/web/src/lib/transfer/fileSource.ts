import type { FileSource } from "@drop/protocol/client";

const MAX_TYPE_LENGTH = 255;

/** Reads a stream by hand, because Safari can't loop over one. */
async function* readStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    await reader.cancel();
  }
}

export function createFileSource(file: File): FileSource {
  return {
    name: file.name,
    size: file.size,
    type: file.type.slice(0, MAX_TYPE_LENGTH),
    read: () => readStream(file.stream()),
  };
}
