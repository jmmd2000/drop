import { describe, expect, test } from "vitest";
import { CHUNK_BYTES } from "../format/frames";
import { createMemorySinks, createMemorySource } from "../testing/memoryFiles";
import { createTransportPair } from "../testing/memoryTransports";
import type { FileSource, TransferEvent } from "./files";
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

describe("a side that goes quiet for a while", () => {
  const timeLimits = { quietMs: 60 };

  /** Runs a transfer to its end, and lists the kinds of event that one side gave, without repeats in a row. */
  async function listEvents(side: "sender" | "receiver", source: FileSource, beforeWrite?: () => Promise<void>): Promise<string[]> {
    const [senderSide, receiverSide] = createTransportPair();
    const { createSink } = createMemorySinks(beforeWrite);
    const types: string[] = [];
    const record = ({ type }: TransferEvent) => {
      if (types.at(-1) !== type) types.push(type);
    };
    await Promise.all([
      sendFiles({ transport: senderSide, code: CODE, files: [source], timeLimits, onEvent: side === "sender" ? record : ignoreEvents }),
      receiveFiles({ transport: receiverSide, code: CODE, decide: async () => createSink, timeLimits, onEvent: side === "receiver" ? record : ignoreEvents }),
    ]);
    return types;
  }

  /** Reads normally, apart from one long wait. */
  function createPausingSource(): FileSource {
    const file = createMemorySource("file.bin", CHUNK_BYTES * 40);
    return {
      ...file,
      async *read() {
        let bytesRead = 0;
        for await (const piece of file.read()) {
          const isHalfway = bytesRead < file.size / 2 && bytesRead + piece.length >= file.size / 2;
          bytesRead += piece.length;
          if (isHalfway) await wait(200);
          yield piece;
        }
      },
    };
  }

  test("is reported to a sender that waits for it, and the transfer carries on", async () => {
    let writes = 0;
    const pauseOnce = async () => {
      writes += 1;
      if (writes === 20) await wait(200);
    };
    expect(await listEvents("sender", createMemorySource("file.bin", CHUNK_BYTES * 40), pauseOnce)).toEqual(["connected", "accepted", "progress", "peerQuiet", "progress", "fileFinished"]);
  });

  test("is reported to a receiver that waits for it", async () => {
    expect(await listEvents("receiver", createPausingSource())).toEqual(["connected", "accepted", "progress", "peerQuiet", "progress", "fileFinished"]);
  });

  test("is not reported to the side that is slow itself", async () => {
    expect(await listEvents("sender", createPausingSource())).not.toContain("peerQuiet");
  });
});
