import { randomBytes } from "node:crypto";
import { answerRequestOverRelay, DropError, receiveOverRelay, requestOverRelay, sendOverRelay, type FileSource, type SinkFactory } from "@drop/protocol/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: TestApp;
let siteURL: string;

beforeEach(async () => {
  app = await startTestApp();
  siteURL = `http://localhost:${app.port}`;
});

afterEach(() => app.stop());

function createSource(content: Buffer): FileSource {
  return {
    name: "file.bin",
    size: content.length,
    type: "",
    async *read() {
      yield content;
    },
  };
}

/** Starts a send, and resolves with its code once there is one. */
async function startSending(files: FileSource[], signal?: AbortSignal): Promise<{ code: string; sending: Promise<void> }> {
  let sending: Promise<void> = Promise.resolve();
  const code = await new Promise<string>((resolve, reject) => {
    sending = sendOverRelay({ siteURL, token: app.ownerToken, files, signal, onEvent: event => event.type === "codeReady" && resolve(event.code) });
    sending.catch(reject);
  });
  return { code, sending };
}

const ignoreEvents = () => undefined;

test("a file crosses a real server whole", async () => {
  const content = randomBytes(20_000_000);
  const received: Uint8Array[] = [];
  const createSink: SinkFactory = async () => ({
    write: async chunk => void received.push(chunk),
    finish: async () => undefined,
    discard: async () => undefined,
  });
  const { code, sending } = await startSending([createSource(content)]);
  await receiveOverRelay({ siteURL, code, decide: async () => createSink, onEvent: ignoreEvents });
  await sending;
  expect(Buffer.concat(received).equals(content)).toBe(true);
  await expect.poll(() => app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
});

test("a wrong word ends both sides, and the code can't be tried again", async () => {
  const { code, sending } = await startSending([createSource(randomBytes(10))]);
  const [roomNumber] = code.split("-");
  const receiving = receiveOverRelay({ siteURL, code: `${roomNumber}-zoo-zoo`, decide: async () => null, onEvent: ignoreEvents });
  await expect(Promise.allSettled([sending, receiving])).resolves.toMatchObject([
    { status: "rejected", reason: { code: "wrongCode" } },
    { status: "rejected", reason: { code: "wrongCode" } },
  ]);

  const secondTry = receiveOverRelay({ siteURL, code, decide: async () => null, onEvent: ignoreEvents });
  await expect(secondTry).rejects.toMatchObject({ code: "notFound" });
});

test("a code with a mistake in it never reaches the server", async () => {
  const receiving = receiveOverRelay({ siteURL: "http://localhost:1", code: "76-rib-security", decide: async () => null, onEvent: ignoreEvents });
  await expect(receiving).rejects.toMatchObject({ code: "invalidCode" });
});

test("a server that isn't there gives a clear error", async () => {
  const receiving = receiveOverRelay({ siteURL: "http://localhost:1", code: "75-rib-security", decide: async () => null, onEvent: ignoreEvents });
  await expect(receiving).rejects.toThrow(new DropError("serverUnreachable", "Could not connect to http://localhost:1"));
});

test("a client that joins and says nothing is dropped, and frees the transfer slot", async () => {
  let silent: TestClient | undefined;
  const sending = sendOverRelay({
    siteURL,
    token: app.ownerToken,
    files: [createSource(randomBytes(10))],
    timeLimits: { meetingMs: 200, stallMs: 60_000 },
    onEvent: event => {
      if (event.type !== "codeReady") return;
      const [roomNumber = ""] = event.code.split("-");
      void TestClient.connect(app).then(client => {
        silent = client;
        client.join(roomNumber);
      });
    },
  });
  await expect(sending).rejects.toMatchObject({ code: "stalled" });
  await expect.poll(() => silent?.isClosed).toBe(true);
  await expect.poll(() => app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
});

describe("files that go wrong", () => {
  const content = randomBytes(2_000_000);

  /** Keeps files in memory, and fails when it's told to. */
  function createSinks(failOn: "create" | "write" | "finish" | null, failingFile = 0) {
    const states: string[] = [];
    const createSink: SinkFactory = async (_file, fileNumber) => {
      const failIf = (step: string): void => {
        if (step === failOn && fileNumber === failingFile) throw new Error("no space left");
      };
      failIf("create");
      states[fileNumber] = "open";
      return {
        write: async () => failIf("write"),
        finish: async () => {
          failIf("finish");
          states[fileNumber] = "finished";
        },
        discard: async () => void (states[fileNumber] = "discarded"),
      };
    };
    return { states, createSink };
  }

  async function transfer(files: FileSource[], createSink: SinkFactory) {
    const { code, sending } = await startSending(files);
    const receiving = receiveOverRelay({ siteURL, code, decide: async () => createSink, onEvent: ignoreEvents });
    const [sender, receiver] = await Promise.allSettled([sending, receiving]);
    return { sender, receiver };
  }

  test.each(["create", "write", "finish"] as const)("a receiver that fails to %s a file ends both sides", async step => {
    const { states, createSink } = createSinks(step);
    const { sender, receiver } = await transfer([createSource(content)], createSink);
    expect(receiver).toMatchObject({ reason: { code: "saveFailed", isFromPeer: false, message: "file.bin can't be saved: no space left" } });
    expect(sender).toMatchObject({ reason: { code: "saveFailed", isFromPeer: true } });
    expect(states).toEqual(step === "create" ? [] : ["discarded"]);
  });

  test("a file that is already complete stays when a later one fails", async () => {
    const { states, createSink } = createSinks("write", 1);
    await transfer([createSource(content), createSource(content)], createSink);
    expect(states).toEqual(["finished", "discarded"]);
  });

  test("a source that can't be read ends both sides, and names the problem", async () => {
    const broken: FileSource = {
      ...createSource(content),
      async *read() {
        yield content.subarray(0, 100_000);
        throw new Error("the drive is gone");
      },
    };
    const { states, createSink } = createSinks(null);
    const { sender, receiver } = await transfer([broken], createSink);
    expect(sender).toMatchObject({ reason: { code: "readFailed", isFromPeer: false, message: "file.bin can't be read: the drive is gone" } });
    expect(receiver).toMatchObject({ reason: { code: "readFailed", isFromPeer: true } });
    expect(states).toEqual(["discarded"]);
  });

  test.each([
    { change: "shrinks", size: content.length + 1 },
    { change: "grows", size: content.length - 1 },
  ])("a source that $change during the send ends both sides", async ({ size }) => {
    const { states, createSink } = createSinks(null);
    const { sender, receiver } = await transfer([{ ...createSource(content), size }], createSink);
    expect(sender).toMatchObject({ reason: { code: "fileChanged", isFromPeer: false } });
    expect(receiver).toMatchObject({ reason: { code: "fileChanged", isFromPeer: true } });
    expect(states).toEqual(["discarded"]);
  });
});

describe("cancelling", () => {
  test("while waiting for someone to join frees the room", async () => {
    const controller = new AbortController();
    const { sending } = await startSending([createSource(randomBytes(10))], controller.signal);
    expect(app.hub.counts.waiting).toBe(1);
    controller.abort();
    await expect(sending).rejects.toMatchObject({ code: "cancelled" });
    await expect.poll(() => app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
  });

  test("while still connecting is not lost", async () => {
    const controller = new AbortController();
    const sending = sendOverRelay({ siteURL, token: app.ownerToken, files: [createSource(randomBytes(10))], signal: controller.signal, onEvent: ignoreEvents });
    controller.abort();
    await expect(sending).rejects.toMatchObject({ code: "cancelled" });
    await expect.poll(() => app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
  });

  test("at the offer reaches the other side through the server, and frees the transfer slot", async () => {
    const controller = new AbortController();
    const { code, sending } = await startSending([createSource(randomBytes(10))]);
    const decide = () => {
      controller.abort();
      return new Promise<null>(() => undefined);
    };
    const receiving = receiveOverRelay({ siteURL, code, decide, signal: controller.signal, onEvent: ignoreEvents });
    await expect(Promise.allSettled([sending, receiving])).resolves.toMatchObject([
      { status: "rejected", reason: { code: "cancelled", isFromPeer: true } },
      { status: "rejected", reason: { code: "cancelled", isFromPeer: false } },
    ]);
    await expect.poll(() => app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
  });
});

describe("a server with no space", () => {
  const content = randomBytes(10);
  const createSink: SinkFactory = async () => ({ write: async () => undefined, finish: async () => undefined, discard: async () => undefined });

  async function restart(settings: Record<string, string>): Promise<void> {
    await app.stop();
    app = await startTestApp(settings);
    siteURL = `http://localhost:${app.port}`;
  }

  test("keeps a receiver trying until there is room, and the code still works", async () => {
    await restart({ MAX_TRANSFERS: "1" });
    const other = await TestClient.connectPair(app);
    const { code, sending } = await startSending([createSource(content)]);
    const reasons: string[] = [];
    const receiving = receiveOverRelay({
      siteURL,
      code,
      timeLimits: { retryMs: 50 },
      decide: async () => createSink,
      onEvent: event => event.type === "waitingForServer" && reasons.push(event.reason),
    });
    await expect.poll(() => reasons).toEqual(["busy"]);
    await new Promise(resolve => setTimeout(resolve, 200));

    other.sender.socket.close();
    await expect(Promise.all([receiving, sending])).resolves.toEqual([true, undefined]);
    expect(reasons).toEqual(["busy"]);
  });

  test("also keeps a receiver trying when the limit on joins is reached", async () => {
    await restart({ JOINS_PER_MINUTE: "1" });
    await TestClient.connectPair(app);
    const { code } = await startSending([createSource(content)]);
    const reasons: string[] = [];
    const receiving = receiveOverRelay({
      siteURL,
      code,
      timeLimits: { retryMs: 20, giveUpMs: 100 },
      decide: async () => null,
      onEvent: event => event.type === "waitingForServer" && reasons.push(event.reason),
    });
    await expect(receiving).rejects.toMatchObject({ code: "rateLimited" });
    expect(reasons).toEqual(["rateLimited"]);
    expect(app.hub.counts.waiting).toBe(1);
  });

  test("can be cancelled while it waits", async () => {
    await restart({ MAX_TRANSFERS: "1" });
    await TestClient.connectPair(app);
    const { code } = await startSending([createSource(content)]);
    const controller = new AbortController();
    const receiving = receiveOverRelay({ siteURL, code, signal: controller.signal, decide: async () => null, onEvent: event => event.type === "waitingForServer" && controller.abort() });
    await expect(receiving).rejects.toMatchObject({ code: "cancelled" });
  });
});

test("someone who isn't signed in sends a file to the owner who asked for it", async () => {
  const content = randomBytes(2_000_000);
  const received: Uint8Array[] = [];
  const createSink: SinkFactory = async () => ({ write: async chunk => void received.push(chunk), finish: async () => undefined, discard: async () => undefined });
  let requesting: Promise<boolean> = Promise.resolve(false);
  const code = await new Promise<string>((resolve, reject) => {
    requesting = requestOverRelay({ siteURL, token: app.ownerToken, decide: async () => createSink, onEvent: event => event.type === "codeReady" && resolve(event.code) });
    requesting.catch(reject);
  });

  await expect(receiveOverRelay({ siteURL, code, decide: async () => null, onEvent: ignoreEvents })).rejects.toMatchObject({ code: "sameRole" });
  await answerRequestOverRelay({ siteURL, code, files: [createSource(content)], onEvent: ignoreEvents });
  await expect(requesting).resolves.toBe(true);
  expect(Buffer.concat(received).equals(content)).toBe(true);
});
