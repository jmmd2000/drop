import { describe, expect, test } from "vitest";
import { CHUNK_BYTES } from "../format/frames";
import { createMemorySinks, createMemorySource } from "../testing/memoryFiles";
import { createTransportPair } from "../testing/memoryTransports";
import type { FileSource } from "./files";
import { receiveFiles } from "./receiving";
import { sendFiles } from "./sending";

const CODE = "75-rib-security";
const ignoreEvents = () => undefined;
const files = [createMemorySource("file.bin", CHUNK_BYTES * 40)];

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

describe("a peer that joins and says nothing", () => {
  const timeLimits = { meetingMs: 50, stallMs: 60_000 };

  test("ends the sender", async () => {
    const [senderSide] = createTransportPair();
    await expect(sendFiles({ transport: senderSide, code: CODE, files, timeLimits, onEvent: ignoreEvents })).rejects.toMatchObject({ code: "stalled" });
  });

  test("ends the receiver", async () => {
    const [, receiverSide] = createTransportPair();
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide: async () => null, timeLimits, onEvent: ignoreEvents });
    await expect(receiving).rejects.toMatchObject({ code: "stalled" });
  });
});

describe("during a transfer", () => {
  const timeLimits = { meetingMs: 30_000, stallMs: 100 };

  function run(sources: FileSource[], beforeWrite?: () => Promise<void>, answerAfterMs = 0) {
    const [senderSide, receiverSide] = createTransportPair();
    const { stored, createSink } = createMemorySinks(beforeWrite);
    const decide = () => wait(answerAfterMs).then(() => createSink);
    const sending = sendFiles({ transport: senderSide, code: CODE, files: sources, timeLimits, onEvent: ignoreEvents });
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide, onEvent: ignoreEvents });
    return { ended: Promise.allSettled([sending, receiving]), stored };
  }

  test("a receiver that stops writing ends the sender, and is told why once it's back", async () => {
    let writes = 0;
    const { ended, stored } = run(files, async () => {
      writes += 1;
      if (writes === 10) await wait(300);
    });
    await expect(ended).resolves.toMatchObject([
      { status: "rejected", reason: { code: "stalled", isFromPeer: false } },
      { status: "rejected", reason: { code: "stalled", isFromPeer: true } },
    ]);
    expect(stored[0]?.state).toBe("discarded");
  });

  test("a slow receiver that keeps answering is not stalled, however long the last chunks take", async () => {
    const { ended } = run(files, () => wait(8));
    await expect(ended).resolves.toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
  });

  test("a person who takes time to answer the offer is not stalled", async () => {
    const { ended } = run(files, undefined, 200);
    await expect(ended).resolves.toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
  });

  test("a slow source doesn't count against the receiver", async () => {
    const file = createMemorySource("slow.bin", CHUNK_BYTES * 40);
    const slowSource: FileSource = {
      ...file,
      async *read() {
        let pieces = 0;
        for await (const piece of file.read()) {
          pieces += 1;
          yield piece;
          // Some chunks are out here that the receiver has written and has no need to acknowledge yet.
          if (pieces === 200) await wait(300);
        }
      },
    };
    const { ended } = run([slowSource]);
    await expect(ended).resolves.toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
  });
});
