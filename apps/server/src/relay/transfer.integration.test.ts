import { randomBytes } from "node:crypto";
import { DropError, receiveOverRelay, sendOverRelay, type FileSource, type SinkFactory } from "@drop/protocol/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";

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
async function startSending(files: FileSource[]): Promise<{ code: string; sending: Promise<void> }> {
  let sending: Promise<void> = Promise.resolve();
  const code = await new Promise<string>((resolve, reject) => {
    sending = sendOverRelay({ siteURL, files, onEvent: event => event.type === "codeReady" && resolve(event.code) });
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
  await expect(receiving).rejects.toMatchObject({ code: "wrongCode" });
  await expect(sending).rejects.toMatchObject({ code: "wrongCode" });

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
