import { equalBytes } from "@noble/curves/utils.js";
import { describe, expect, test } from "vitest";
import { FileSealer } from "../crypto/fileChunks";
import { CHUNK_BYTES } from "../format/frames";
import type { OfferedFile } from "../format/peerMessages";
import { createMemorySinks, createMemorySource } from "../testing/memoryFiles";
import { createTransportPair } from "../testing/memoryTransports";
import type { FileSource, SinkFactory, TransferEvent } from "./files";
import { meetAsReceiver, meetAsSender } from "./meeting";
import type { PeerChannel } from "./peerChannel";
import { receiveFiles, type ReceiveOptions } from "./receiving";
import { sendFiles } from "./sending";
import { SEND_WINDOW_CHUNKS } from "./sendWindow";
import type { Transport } from "./transport";

const CODE = "75-rib-security";
const ignoreEvents = () => undefined;
const file = createMemorySource("photo.jpg", 1234);

function runBothSides(files: FileSource[], decide: ReceiveOptions["decide"]) {
  const [senderSide, receiverSide] = createTransportPair();
  const senderEvents: TransferEvent[] = [];
  const receiverEvents: TransferEvent[] = [];
  return {
    senderEvents,
    receiverEvents,
    sending: sendFiles({ transport: senderSide, code: CODE, files, onEvent: event => senderEvents.push(event) }),
    receiving: receiveFiles({ transport: receiverSide, code: CODE, decide, onEvent: event => receiverEvents.push(event) }),
  };
}

describe("an offer", () => {
  test("shows the receiver each file's name, size and type", async () => {
    let offered: OfferedFile[] = [];
    const { sending, receiving } = runBothSides([file], async files => {
      offered = files;
      return createMemorySinks().createSink;
    });
    await Promise.all([sending, receiving]);
    expect(offered).toEqual([{ name: "photo.jpg", size: 1234, type: "application/octet-stream" }]);
  });

  test("that is declined ends the sender with that reason", async () => {
    const { sending, receiving } = runBothSides([file], async () => null);
    await expect(sending).rejects.toMatchObject({ code: "declined" });
    await expect(receiving).resolves.toBe(false);
  });

  test("with a bad name never leaves the sender", async () => {
    const [senderSide] = createTransportPair();
    const files = [createMemorySource("a‮b", 1)];
    const sending = sendFiles({ transport: senderSide, code: CODE, files, onEvent: ignoreEvents });
    await expect(sending).rejects.toMatchObject({ code: "badOffer", message: expect.stringContaining("characters") });
  });
});

describe("a transfer", () => {
  const files = [createMemorySource("big.bin", CHUNK_BYTES * 300 + 17), createMemorySource("empty.txt", 0), createMemorySource("exact.bin", CHUNK_BYTES * 2), createMemorySource("small.txt", 5)];
  const totalBytes = files.reduce((total, { size }) => total + size, 0);

  test("delivers every file whole, including an empty one and an exact number of chunks", async () => {
    const { stored, createSink } = createMemorySinks();
    const { sending, receiving } = runBothSides(files, async () => createSink);
    await expect(Promise.all([sending, receiving])).resolves.toEqual([undefined, true]);

    expect(stored.map(({ name, state }) => ({ name, state }))).toEqual(files.map(({ name }) => ({ name, state: "finished" })));
    for (const [fileNumber, source] of files.entries()) {
      expect(equalBytes(stored[fileNumber]?.content ?? new Uint8Array(), source.content)).toBe(true);
    }
  });

  test("reports the same hashes and the full progress on both sides", async () => {
    const { sending, receiving, senderEvents, receiverEvents } = runBothSides(files, async () => createMemorySinks().createSink);
    await Promise.all([sending, receiving]);

    const finishedFiles = (events: TransferEvent[]) => events.filter(event => event.type === "fileFinished");
    expect(finishedFiles(senderEvents)).toHaveLength(files.length);
    expect(finishedFiles(senderEvents)).toEqual(finishedFiles(receiverEvents));
    for (const events of [senderEvents, receiverEvents]) {
      const lastProgress = events.findLast(event => event.type === "progress");
      expect(lastProgress).toMatchObject({ doneBytes: totalBytes, totalBytes });
    }
  });

  test("waits when the receiver has 128 chunks that it hasn't written", async () => {
    const [senderSide, receiverSide] = createTransportPair();
    let sentFrames = 0;
    const countingSide: Transport = {
      ...senderSide,
      send: frame => {
        if (frame[0] === 2) sentFrames += 1;
        return senderSide.send(frame);
      },
    };
    let startWriting: () => void = () => undefined;
    const canWrite = new Promise<void>(resolve => (startWriting = resolve));

    const sending = sendFiles({ transport: countingSide, code: CODE, files, onEvent: ignoreEvents });
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide: async () => createMemorySinks(() => canWrite).createSink, onEvent: ignoreEvents });
    await expect.poll(() => sentFrames).toBe(SEND_WINDOW_CHUNKS);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(sentFrames).toBe(SEND_WINDOW_CHUNKS);

    startWriting();
    await expect(Promise.all([sending, receiving])).resolves.toEqual([undefined, true]);
  });
});

describe("a file that has arrived whole stays", () => {
  /** Runs both sides, and calls back once the receiver has kept the file and before it confirms it. */
  async function interruptAfterKeeping(files: FileSource[], interrupt: (sender: Transport, receiver: AbortController) => void) {
    const [senderSide, receiverSide] = createTransportPair();
    const controller = new AbortController();
    const { stored, createSink } = createMemorySinks();
    const createInterruptedSink: SinkFactory = async (offered, fileNumber) => {
      const sink = await createSink(offered, fileNumber);
      const finish = async () => {
        await sink.finish();
        interrupt(senderSide, controller);
      };
      return { ...sink, finish };
    };
    const events: TransferEvent[] = [];
    const sending = sendFiles({ transport: senderSide, code: CODE, files, onEvent: ignoreEvents });
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide: async () => createInterruptedSink, signal: controller.signal, onEvent: event => events.push(event) });
    const [, received] = await Promise.allSettled([sending, receiving]);
    return { received, kept: stored[0], lastEvent: events.at(-1) };
  }

  test("when the connection ends before it is confirmed", async () => {
    const { received, kept, lastEvent } = await interruptAfterKeeping([file, file], sender => void sender.close());
    expect(received).toMatchObject({ status: "rejected", reason: { code: "peerLeft" } });
    expect(kept?.content).toEqual(file.content);
    expect(lastEvent).toMatchObject({ type: "fileFinished", fileNumber: 0 });
  });

  test("when the receiver cancels before it is confirmed", async () => {
    const { received, kept, lastEvent } = await interruptAfterKeeping([file], (_sender, receiver) => receiver.abort());
    expect(received).toMatchObject({ status: "rejected", reason: { code: "cancelled" } });
    expect(kept?.content).toEqual(file.content);
    expect(lastEvent).toMatchObject({ type: "fileFinished", fileNumber: 0 });
  });
});

describe("once every file has arrived", () => {
  /** Runs both sides, and calls back when the sender hears that the last file has arrived. */
  async function interruptBeforeDone(interrupt: (transports: [Transport, Transport], sender: AbortController) => void) {
    const transports = createTransportPair();
    const controller = new AbortController();
    const onEvent = (event: TransferEvent) => {
      if (event.type === "fileFinished") interrupt(transports, controller);
    };
    const sending = sendFiles({ transport: transports[0], code: CODE, files: [file], signal: controller.signal, onEvent });
    const receiving = receiveFiles({ transport: transports[1], code: CODE, decide: async () => createMemorySinks().createSink, onEvent: ignoreEvents });
    return Promise.allSettled([sending, receiving]);
  }

  test("a connection that breaks leaves both sides finished", async () => {
    const results = await interruptBeforeDone(transports => transports.forEach(transport => void transport.close()));
    expect(results).toEqual([
      { status: "fulfilled", value: undefined },
      { status: "fulfilled", value: true },
    ]);
  });

  test("a cancel is still a cancel", async () => {
    const [sent] = await interruptBeforeDone((_transports, sender) => sender.abort());
    expect(sent).toMatchObject({ status: "rejected", reason: { code: "cancelled" } });
  });
});

describe("a peer that doesn't follow the rules", () => {
  /** Meets a real receiver, and gets as far as sending files. */
  async function startAsSender(offered: OfferedFile[]) {
    const [attackerSide, receiverSide] = createTransportPair();
    const { stored, createSink } = createMemorySinks();
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide: async () => createSink, onEvent: ignoreEvents });
    const sources = offered.map(file => ({ ...file, read: () => createMemorySource(file.name, 0).read() }));
    const { channel } = await meetAsSender(attackerSide, CODE, sources);
    await channel.expect("accept");
    return { channel, receiving, stored };
  }

  async function sendContent(channel: PeerChannel, content: Uint8Array<ArrayBuffer>): Promise<void> {
    await channel.sendChunk(await new FileSealer(channel.dataKey, 0, content.length).seal(content));
  }

  test("a file whose hash doesn't match is removed", async () => {
    const { channel, receiving, stored } = await startAsSender([{ name: "a", size: 3, type: "" }]);
    await sendContent(channel, Uint8Array.of(1, 2, 3));
    await channel.send({ type: "fileSent", fileNumber: 0, hash: "0".repeat(64) });
    await expect(receiving).rejects.toMatchObject({ code: "corrupt" });
    expect(stored[0]?.state).toBe("discarded");
  });

  test("a sender that stops part way through a file leaves nothing behind", async () => {
    const { channel, receiving, stored } = await startAsSender([{ name: "a", size: CHUNK_BYTES * 2, type: "" }]);
    await channel.send({ type: "done" });
    await expect(receiving).rejects.toMatchObject({ code: "corrupt" });
    expect(stored[0]?.state).toBe("discarded");
  });

  test("a receiver that confirms a different file ends the sender", async () => {
    const [senderSide, attackerSide] = createTransportPair();
    const sending = sendFiles({ transport: senderSide, code: CODE, files: [file], onEvent: ignoreEvents });
    const { channel } = await meetAsReceiver(attackerSide, CODE);
    await channel.send({ type: "accept" });
    await channel.send({ type: "fileReceived", fileNumber: 0, hash: "0".repeat(64) });
    await expect(sending).rejects.toMatchObject({ code: "corrupt" });
  });
});

test("a side whose peer leaves hears that it left", async () => {
  const [senderSide, receiverSide] = createTransportPair();
  const sending = sendFiles({ transport: senderSide, code: CODE, files: [file], onEvent: ignoreEvents });
  void receiverSide.close();
  await expect(sending).rejects.toMatchObject({ code: "peerLeft" });
});
