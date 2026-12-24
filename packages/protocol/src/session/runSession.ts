import { encodeCancelledFrame } from "../format/frames";
import { runCancellable, cancelledHere } from "./cancelling";
import type { TransferEvent } from "./files";
import { meetAsReceiver, meetAsSender } from "./meeting";
import type { PeerChannel, PeerRole } from "./peerChannel";
import type { Transport } from "./transport";

/** A path to the peer can be stuck, so telling it something must not take longer than this. */
const TELL_PEER_WITHIN_MS = 1000;

export interface SessionOptions {
  transport: Transport;
  code: string;
  onEvent: (event: TransferEvent) => void;
  /** Aborting it cancels the transfer, and the other side is told. */
  signal?: AbortSignal;
}

/** Meets the other side, runs the body, and closes the transport however that ends. */
export async function runSession<Result>(role: PeerRole, options: SessionOptions, body: (channel: PeerChannel) => Promise<Result>): Promise<Result> {
  const { transport, code, onEvent, signal } = options;
  let channel: PeerChannel | null = null;
  let telling = Promise.resolve();

  const cancel = (): void => {
    const sent = channel ? channel.send({ type: "cancel", reason: "cancelled" }) : transport.send(encodeCancelledFrame());
    telling = finishWithin(TELL_PEER_WITHIN_MS, sent).then(() => transport.close());
    channel?.end(cancelledHere());
  };

  try {
    return await runCancellable(signal, cancel, async () => {
      channel = role === "sender" ? await meetAsSender(transport, code) : await meetAsReceiver(transport, code);
      onEvent({ type: "connected" });
      return body(channel);
    });
  } finally {
    await telling;
    transport.close();
  }
}

/** Waits for work to end in any way, but only for this long. */
async function finishWithin(milliseconds: number, work: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<void>(resolve => (timer = setTimeout(resolve, milliseconds)));
  await Promise.race([work.catch(() => undefined), timeUp]);
  clearTimeout(timer);
}
