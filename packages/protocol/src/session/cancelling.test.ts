import { describe, expect, test, vi } from "vitest";
import { CHUNK_BYTES } from "../format/frames";
import { createMemorySinks, createMemorySource } from "../testing/memoryFiles";
import { createTransportPair } from "../testing/memoryTransports";
import { waitFor } from "./cancelling";
import type { TransferEvent } from "./files";
import { receiveFiles } from "./receiving";
import { sendFiles } from "./sending";
import type { Transport } from "./transport";

const CODE = "75-rib-security";
const files = [createMemorySource("big.bin", CHUNK_BYTES * 400)];

type Stage = "handshake" | "offer" | "transfer";

/** Runs both sides, and cancels one of them when it reaches the stage. */
async function cancelAt(stage: Stage, cancelledSide: "sender" | "receiver") {
  const [senderSide, receiverSide] = createTransportPair();
  const controller = new AbortController();
  const { stored, createSink } = createMemorySinks();
  const optionsFor = (side: "sender" | "receiver", transport: Transport) => ({
    transport,
    code: CODE,
    signal: side === cancelledSide ? controller.signal : undefined,
    onEvent: (event: TransferEvent) => {
      if (stage === "transfer" && side === cancelledSide && event.type === "progress") controller.abort();
    },
  });

  const sending = sendFiles({ ...optionsFor("sender", senderSide), files });
  const receiving = receiveFiles({
    ...optionsFor("receiver", receiverSide),
    decide: () => {
      if (stage !== "offer") return Promise.resolve(createSink);
      controller.abort();
      return new Promise(() => undefined);
    },
  });
  if (stage === "handshake") controller.abort();

  const [senderResult, receiverResult] = await Promise.allSettled([sending, receiving]);
  return { cancelled: cancelledSide === "sender" ? senderResult : receiverResult, other: cancelledSide === "sender" ? receiverResult : senderResult, stored };
}

describe.each(["sender", "receiver"] as const)("when the %s cancels", side => {
  test.each(["handshake", "offer", "transfer"] as const)("during the %s, both sides know that it was cancelled, and by whom", async stage => {
    const { cancelled, other, stored } = await cancelAt(stage, side);
    expect(cancelled).toMatchObject({ status: "rejected", reason: { code: "cancelled", isFromPeer: false } });
    expect(other).toMatchObject({ status: "rejected", reason: { code: "cancelled", isFromPeer: true } });
    expect(stored.map(file => file.state)).toEqual(stage === "transfer" ? ["discarded"] : []);
  });
});

test("a path that is stuck can't hold up a cancel for long", async () => {
  const [senderSide] = createTransportPair();
  // Nothing gets through, and a send fails only when the path closes.
  const stuckSide: Transport = { ...senderSide, send: () => senderSide.receive().then(() => undefined) };
  const controller = new AbortController();
  const startedAt = performance.now();
  const sending = sendFiles({ transport: stuckSide, code: CODE, files, signal: controller.signal, onEvent: () => undefined });
  controller.abort();
  await expect(sending).rejects.toMatchObject({ code: "cancelled" });
  expect(performance.now() - startedAt).toBeLessThan(1500);
});

test("a wait that is cancelled before or during it leaves no timer behind", async () => {
  vi.useFakeTimers();
  const during = new AbortController();
  const waiting = waitFor(1000, during.signal);
  during.abort();
  await expect(waiting).rejects.toMatchObject({ code: "cancelled" });
  await expect(waitFor(1000, AbortSignal.abort())).rejects.toMatchObject({ code: "cancelled" });
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});
