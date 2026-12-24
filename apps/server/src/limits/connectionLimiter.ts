/** Caps how many connections are open, in all and for each key. */
export class ConnectionLimiter {
  private readonly totalLimit: number;
  private readonly limitPerKey: number;
  private readonly countsByKey = new Map<string, number>();
  private total = 0;

  constructor(totalLimit: number, limitPerKey: number) {
    this.totalLimit = totalLimit;
    this.limitPerKey = limitPerKey;
  }

  /** Counts a new connection. Returns false, and doesn't count it, when there is no room. Every one that is counted needs a `remove`. */
  add(key: string): boolean {
    const count = this.countsByKey.get(key) ?? 0;
    if (this.total >= this.totalLimit || count >= this.limitPerKey) return false;
    this.total += 1;
    this.countsByKey.set(key, count + 1);
    return true;
  }

  remove(key: string): void {
    const count = this.countsByKey.get(key) ?? 0;
    this.total -= 1;
    if (count > 1) {
      this.countsByKey.set(key, count - 1);
    } else {
      this.countsByKey.delete(key);
    }
  }
}
