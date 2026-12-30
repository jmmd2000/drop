import { DropError, type DropErrorCode } from "../format/errors";
import { encodeCancelledFrame } from "../format/frames";
import { cancelReasonSchema, type CancelReason } from "../format/peerMessages";
import type { TransferOutcome } from "../format/serverMessages";
import { cancelledHere, runCancellable } from "./cancelling";
import type { TransferEvent } from "./files";
import type { Meeting } from "./meeting";
import type { PeerChannel } from "./peerChannel";
import { DEFAULT_TIME_LIMITS, runWithin, type TimeLimits } from "./timeLimits";
import type { Transport } from "./transport";

/** A path to the peer can be stuck, so telling it something must not take longer than this, and neither must closing. */
const SAY_GOODBYE_WITHIN_MS = 1000;

export interface SessionOptions {
  transport: Transport;
  code: string;
  onEvent: (event: TransferEvent) => void;
  /** Aborting it cancels the transfer, and the other side is told. */
  signal?: AbortSignal;
  /** Replaces some of the usual time limits. */
  timeLimits?: Partial<TimeLimits>;
  /** Called once with how it ended, while the transport is still open. */
  onOutcome?: (outcome: TransferOutcome) => void;
}

/** Every other error is a plain failure. */
const OUTCOMES: Partial<Record<DropErrorCode, TransferOutcome>> = {
  cancelled: "cancelled",
  declined: "declined",
  wrongCode: "wrongCode",
  peerLeft: "connectionLost",
  connectionLost: "connectionLost",
  stalled: "connectionLost",
};

function outcomeOf(error: unknown): TransferOutcome {
  return (error instanceof DropError && OUTCOMES[error.code]) || "failed";
}

/** The reason to give the other side for a failure on this side, or null if it has no use for one. */
function reasonForPeer(error: unknown): CancelReason | null {
  if (!(error instanceof DropError) || error.isFromPeer) return null;
  return cancelReasonSchema.safeParse(error.code).data ?? null;
}

/** Meets the other side, runs the body, which resolves with false when the files were declined, and closes the transport however that ends. */
export async function runSession<Result extends boolean | void>(options: SessionOptions, meet: () => Promise<Meeting>, body: (meeting: Meeting) => Promise<Result>): Promise<Result> {
  const { transport, onEvent, signal } = options;
  const { meetingMs } = { ...DEFAULT_TIME_LIMITS, ...options.timeLimits };
  let channel: PeerChannel | null = null;
  let hasReported = false;
  const report = (outcome: TransferOutcome): void => {
    if (!hasReported) options.onOutcome?.(outcome);
    hasReported = true;
  };

  const tellPeer = (reason: CancelReason): Promise<void> => {
    const sent = channel ? channel.send({ type: "cancel", reason }) : transport.send(encodeCancelledFrame());
    return finishWithin(SAY_GOODBYE_WITHIN_MS, sent);
  };
  let cancelling = Promise.resolve();
  const cancel = (): void => {
    // Closing makes everything that is still waiting fail, and that ends the session.
    cancelling = tellPeer("cancelled").then(() => {
      report("cancelled");
      void transport.close();
    });
    channel?.end(cancelledHere());
  };

  try {
    const result = await runCancellable(signal, cancel, async () => {
      const meeting = await runWithin(meetingMs, () => void transport.close(), meet);
      channel = meeting.channel;
      onEvent({ type: "connected" });
      return body(meeting);
    });
    report(result === false ? "declined" : "finished");
    return result;
  } catch (error) {
    const reason = reasonForPeer(error);
    // A person's cancel has been passed on already, by the time it ends up here.
    if (channel && reason && reason !== "cancelled") await tellPeer(reason);
    await cancelling;
    report(outcomeOf(error));
    throw error;
  } finally {
    await cancelling;
    // A browser drops whatever a socket has left when its worker ends, and that can be the last message.
    await finishWithin(SAY_GOODBYE_WITHIN_MS, transport.close());
  }
}

/** Waits for work to end in any way, but only for this long. */
async function finishWithin(milliseconds: number, work: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<void>(resolve => (timer = setTimeout(resolve, milliseconds)));
  await Promise.race([work.catch(() => undefined), timeUp]);
  clearTimeout(timer);
}
