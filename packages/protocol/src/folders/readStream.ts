/** Reads a stream by hand, because Safari can't loop over one. */
export async function* readStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    // A stream that has failed can't be cancelled, and its own error is the one to report.
    await reader.cancel().catch(() => undefined);
  }
}
