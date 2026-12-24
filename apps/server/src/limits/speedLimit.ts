/** How much can go through at once after a quiet spell, as a part of one second's worth. */
const BURST_SECONDS = 0.25;

/**
 * Limits a speed, over everything that shares it. It keeps an allowance that fills up all the time and that
 * bytes are taken from. Taking too much is allowed, and the taker then waits until the allowance has caught up.
 */
export class SpeedLimit {
  private readonly bytesPerSecond: number;
  private readonly now: () => number;
  private allowance: number;
  private updatedAt: number;

  constructor(bytesPerSecond: number, now: () => number = () => performance.now()) {
    this.bytesPerSecond = bytesPerSecond;
    this.now = now;
    this.allowance = bytesPerSecond * BURST_SECONDS;
    this.updatedAt = now();
  }

  /** Takes bytes that have been sent, and gives how many milliseconds to wait before sending more. */
  take(bytes: number): number {
    const time = this.now();
    const refill = ((time - this.updatedAt) / 1000) * this.bytesPerSecond;
    this.allowance = Math.min(this.allowance + refill, this.bytesPerSecond * BURST_SECONDS) - bytes;
    this.updatedAt = time;
    return this.allowance >= 0 ? 0 : (-this.allowance / this.bytesPerSecond) * 1000;
  }
}
