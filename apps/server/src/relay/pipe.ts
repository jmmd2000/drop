import type { WebSocket } from "ws";

/** With more than this waiting to go out, the pipe stops reading from the source. */
export const HOLD_ABOVE_BYTES = 1024 * 1024;
/** Reading starts again below this. The gap stops the source flipping between the two on every message. */
const RELEASE_BELOW_BYTES = HOLD_ABOVE_BYTES / 4;

/**
 * Copies binary messages one way, from one socket to another.
 *
 * Honest clients limit how much they send ahead, but the server can't rely on that. When the
 * destination is slow, the pipe pauses the source socket. TCP then slows the sender down, and
 * nothing piles up here.
 */
export class Pipe {
  private readonly source: WebSocket;
  private readonly destination: WebSocket;
  private isHeld = false;
  private isStopped = false;

  constructor(source: WebSocket, destination: WebSocket) {
    this.source = source;
    this.destination = destination;
  }

  /** How many bytes the server holds because the destination hasn't taken them yet. */
  get waitingBytes(): number {
    return this.destination.bufferedAmount;
  }

  forward(message: Buffer): void {
    if (this.isStopped) return;
    this.destination.send(message, { binary: true }, () => this.releaseIfDrained());
    if (!this.isHeld && this.waitingBytes > HOLD_ABOVE_BYTES) {
      this.isHeld = true;
      this.source.pause();
    }
  }

  /** Forwards nothing more. The source reads again, because a paused socket can't see the reply to a close. */
  stop(): void {
    this.isStopped = true;
    this.release();
  }

  private releaseIfDrained(): void {
    if (this.waitingBytes < RELEASE_BELOW_BYTES) {
      this.release();
    }
  }

  private release(): void {
    if (!this.isHeld) return;
    this.isHeld = false;
    this.source.resume();
  }
}
