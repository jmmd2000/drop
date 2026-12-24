const ONE_MINUTE_MS = 60_000;

/** Allows a number of events a minute for each key. A key is forgotten a minute after its first event. */
export class RateLimiter {
  private readonly limit: number;
  private readonly counts = new Map<string, number>();

  constructor(limit: number) {
    this.limit = limit;
  }

  /** Counts one event, and returns whether it's within the limit. */
  allow(key: string): boolean {
    const count = (this.counts.get(key) ?? 0) + 1;
    if (count === 1) {
      setTimeout(() => this.counts.delete(key), ONE_MINUTE_MS).unref();
    }
    this.counts.set(key, count);
    return count <= this.limit;
  }
}
