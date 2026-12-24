import { DropError } from "../format/errors";

/** The most chunks a sender has out that the receiver hasn't written yet. That is about 8 MB. */
export const SEND_WINDOW_CHUNKS = 128;
/** How many chunks the receiver writes before it says so. */
export const ACKNOWLEDGE_EVERY_CHUNKS = 8;

/** Keeps the sender from getting too far ahead of the receiver, so nothing on the way has to hold much. */
export class SendWindow {
  /** The sizes of the chunks that are still out, oldest first. */
  private readonly chunksOut: number[] = [];
  private acknowledgedChunks = 0;
  private failure: Error | null = null;
  private wake: () => void = () => undefined;

  /** Waits until one more chunk may go out. Fails if the session does. Only one caller can wait at a time. */
  async waitForRoom(): Promise<void> {
    while (!this.failure && this.chunksOut.length >= SEND_WINDOW_CHUNKS) {
      await new Promise<void>(resolve => (this.wake = resolve));
    }
    if (this.failure) throw this.failure;
  }

  /** Whether enough chunks are out that the receiver has to acknowledge some. */
  get isAcknowledgementDue(): boolean {
    return this.chunksOut.length >= ACKNOWLEDGE_EVERY_CHUNKS;
  }

  addChunk(bytes: number): void {
    this.chunksOut.push(bytes);
  }

  /** Takes the total number of chunks the receiver has written, and gives the bytes that are newly written. */
  acknowledge(totalChunks: number): number {
    const newChunks = totalChunks - this.acknowledgedChunks;
    if (newChunks < 1 || newChunks > this.chunksOut.length) {
      throw new DropError("corrupt", "The receiver acknowledged chunks that were never sent");
    }
    this.acknowledgedChunks = totalChunks;
    this.wake();
    return this.chunksOut.splice(0, newChunks).reduce((total, bytes) => total + bytes, 0);
  }

  fail(error: Error): void {
    this.failure = error;
    this.wake();
  }
}
