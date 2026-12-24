import { DropError } from "../format/errors";
import type { CancelReason } from "../format/peerMessages";

export function cancelledByPeer(reason: CancelReason): DropError {
  return new DropError(reason, `The other side ended the transfer: ${reason}`, { isFromPeer: true });
}

export function cancelledHere(): DropError {
  return new DropError("cancelled", "This side cancelled the transfer");
}

/** Waits, unless the signal aborts first. */
export function waitFor(milliseconds: number, signal: AbortSignal | undefined): Promise<void> {
  let stop: () => void = () => undefined;
  const wait = () =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, milliseconds);
      stop = () => {
        clearTimeout(timer);
        reject(cancelledHere());
      };
    });
  return runCancellable(signal, () => stop(), wait);
}

/**
 * Runs work that a person can cancel. When the signal aborts, `stop` is called, and it must make the work fail.
 * The result is then always a `cancelled` error, whatever the work failed with.
 */
export async function runCancellable<Result>(signal: AbortSignal | undefined, stop: () => void, work: () => Promise<Result>): Promise<Result> {
  if (signal?.aborted) throw cancelledHere();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    return await work();
  } catch (error) {
    throw signal?.aborted ? cancelledHere() : error;
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}
