import type { WebSocket } from "ws";
import type { SpeedLimit } from "../limits/speedLimit";

/** With more than this waiting to go out, the pipe stops reading from the source. */
export const HOLD_ABOVE_BYTES = 1024 * 1024;
/** Reading starts again below this. The gap stops the source flipping between the two on every message. */
const RELEASE_BELOW_BYTES = HOLD_ABOVE_BYTES / 4;

/**
 * Copies binary messages one way, from one socket to another.
 *
 * Honest clients limit how much they send ahead, but the server can't rely on that. When the
 * destination is slow, or a speed limit is reached, the pipe pauses the source socket. TCP then
 * slows the sender down, and nothing piles up here.
 */
export class Pipe {
  private readonly source: WebSocket;
  private readonly destination: WebSocket;
  private readonly speedLimits: SpeedLimit[];
  private isDestinationSlow = false;
  /** Set while the source has to wait for a speed limit. */
  private speedTimer: NodeJS.Timeout | null = null;
  private isStopped = false;

  constructor(source: WebSocket, destination: WebSocket, speedLimits: SpeedLimit[]) {
    this.source = source;
    this.destination = destination;
    this.speedLimits = speedLimits;
  }

  /** How many bytes the server holds because the destination hasn't taken them yet. */
  get waitingBytes(): number {
    return this.destination.bufferedAmount;
  }

  forward(message: Buffer): void {
    if (this.isStopped) return;
    this.destination.send(message, { binary: true }, () => this.handleSent());
    if (this.waitingBytes > HOLD_ABOVE_BYTES) this.isDestinationSlow = true;
    this.waitForSpeedLimits(message.length);
    this.pauseOrResume();
  }

  /** Forwards nothing more. The source reads again, because a paused socket can't see the reply to a close. */
  stop(): void {
    this.isStopped = true;
    this.isDestinationSlow = false;
    this.clearSpeedTimer();
    this.pauseOrResume();
  }

  private handleSent(): void {
    if (this.waitingBytes >= RELEASE_BELOW_BYTES) return;
    this.isDestinationSlow = false;
    this.pauseOrResume();
  }

  private waitForSpeedLimits(sentBytes: number): void {
    const waitMs = Math.max(...this.speedLimits.map(limit => limit.take(sentBytes)));
    if (waitMs === 0) return;
    this.clearSpeedTimer();
    this.speedTimer = setTimeout(() => {
      this.speedTimer = null;
      this.pauseOrResume();
    }, waitMs);
  }

  private clearSpeedTimer(): void {
    if (this.speedTimer) clearTimeout(this.speedTimer);
    this.speedTimer = null;
  }

  /** The source can only be read when neither the destination nor a speed limit is holding it. */
  private pauseOrResume(): void {
    const isHeld = this.isDestinationSlow || this.speedTimer !== null;
    if (isHeld === this.source.isPaused) return;
    if (isHeld) {
      this.source.pause();
    } else {
      this.source.resume();
    }
  }
}
