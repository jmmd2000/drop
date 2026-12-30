import { DropError } from "../format/errors";

export interface TimeLimits {
  /** How long the other side gets for the handshake and the offer. It takes a second or two when both sides are there. */
  meetingMs: number;
  /** How long a receiver can go without answering while the sender waits for it. */
  stallMs: number;
  /** How long a side waits for the other one during a transfer before it says so. The transfer carries on. */
  quietMs: number;
  /** How long a receiver waits before it tries again to join on a server that is full. */
  retryMs: number;
  /** How long it keeps trying. A code doesn't last longer than this. */
  giveUpMs: number;
}

export const DEFAULT_TIME_LIMITS: TimeLimits = { meetingMs: 30_000, stallMs: 60_000, quietMs: 10_000, retryMs: 15_000, giveUpMs: 600_000 };

export function stalled(): DropError {
  return new DropError("stalled", "The other side stopped answering");
}

/**
 * Runs work that has a time limit. When the time is up, `stop` is called, and it must make the work fail.
 * The result is then a `stalled` error.
 */
export async function runWithin<Result>(milliseconds: number, stop: () => void, work: () => Promise<Result>): Promise<Result> {
  let isTimeUp = false;
  const timer = setTimeout(() => {
    isTimeUp = true;
    stop();
  }, milliseconds);
  try {
    return await work();
  } catch (error) {
    throw isTimeUp ? stalled() : error;
  } finally {
    clearTimeout(timer);
  }
}

/** Calls back when nothing has been heard for too long. It runs only while an answer is due. */
export class StallTimer {
  private readonly milliseconds: number;
  private readonly onStalled: () => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isEnded = false;

  constructor(milliseconds: number, onStalled: () => void) {
    this.milliseconds = milliseconds;
    this.onStalled = onStalled;
  }

  /** Starts to count, unless it's counting already. */
  start(): void {
    if (this.isEnded) return;
    this.timer ??= setTimeout(this.onStalled, this.milliseconds);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Stops for good. A timer that is left running keeps the command line from exiting. */
  end(): void {
    this.isEnded = true;
    this.stop();
  }
}
