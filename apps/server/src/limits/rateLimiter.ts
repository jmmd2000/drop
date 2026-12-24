export const ONE_MINUTE_MS = 60_000;

interface Window {
  count: number;
  timer: NodeJS.Timeout;
}

/** Allows a number of events for each key in a length of time, which starts at the key's first event. */
export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly windows = new Map<string, Window>();

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** Counts one event, and returns whether it's within the limit. */
  allow(key: string): boolean {
    const window = this.windows.get(key) ?? this.openWindow(key);
    window.count += 1;
    return window.count <= this.limit;
  }

  /** Forgets everything the key has done. */
  reset(key: string): void {
    clearTimeout(this.windows.get(key)?.timer);
    this.windows.delete(key);
  }

  private openWindow(key: string): Window {
    const timer = setTimeout(() => this.windows.delete(key), this.windowMs).unref();
    const window = { count: 0, timer };
    this.windows.set(key, window);
    return window;
  }
}
