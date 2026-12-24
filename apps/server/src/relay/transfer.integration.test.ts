import { randomBytes } from "node:crypto";
import { DropError, receiveOverRelay, sendOverRelay, type FileSource, type SinkFactory } from "@drop/protocol/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";
import { TestClient } from "../testing/testClient";

let app: RunningApp;
let siteURL: string;

beforeEach(async () => {
  app = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0" }));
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
    sending = sendOverRelay({ siteURL, files, signal, onEvent: event => event.type === "codeReady" && resolve(event.code) });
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
  expect(app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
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
    const sending = sendOverRelay({ siteURL, files: [createSource(randomBytes(10))], signal: controller.signal, onEvent: ignoreEvents });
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
