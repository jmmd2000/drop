/** Runs a few pieces of work at a time, and lets a limited number wait. */
export class WorkQueue {
  private readonly maxRunning: number;
  private readonly maxWaiting: number;
  private readonly waiting: (() => void)[] = [];
  private running = 0;

  constructor(maxRunning: number, maxWaiting: number) {
    this.maxRunning = maxRunning;
    this.maxWaiting = maxWaiting;
  }

  get isFull(): boolean {
    return this.running >= this.maxRunning && this.waiting.length >= this.maxWaiting;
  }

  /** Runs the work when it's its turn. Check `isFull` first. */
  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this.isFull) throw new Error("There is no room to wait");
    if (this.running >= this.maxRunning) {
      await new Promise<void>(resolve => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }

    try {
      return await work();
    } finally {
      // The next one takes over this one's place, so the number running stays the same.
      const startNext = this.waiting.shift();
      if (startNext) {
        startNext();
      } else {
        this.running -= 1;
      }
    }
  }
}
