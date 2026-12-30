import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { receiveOverRelay, requestOverRelay, sendOverRelay, answerRequestOverRelay, type FileSource, type SinkFactory, type TransferEvent } from "@drop/protocol/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openDatabase } from "../store/database";
import { TotalsStore } from "../store/totalsStore";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let folder: string;
let app: TestApp;
let siteURL: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-data-"));
  app = await startTestApp({ DATABASE_PATH: path.join(folder, "drop.sqlite") });
  siteURL = `http://localhost:${app.port}`;
});

afterEach(() => rm(folder, { recursive: true }));

/** Stops the server, and gives what it saved, except for how much data moved and for how long. */
async function stopAndRead(): Promise<Record<string, number>> {
  await expect.poll(() => app.hub.counts.connections).toBe(0);
  await app.stop();
  const database = openDatabase(path.join(folder, "drop.sqlite"));
  const totals = new TotalsStore(database).since("2000-01-01");
  database.close();
  return Object.fromEntries(totals.filter(({ name }) => name !== "movingMs" && name !== "movedBytes").map(({ name, amount }) => [name, amount]));
}

const files: FileSource[] = [
  {
    name: "file.bin",
    size: 500_000,
    type: "",
    async *read() {
      yield Buffer.alloc(500_000);
    },
  },
];
const accept = async (): Promise<SinkFactory> => async () => ({ write: async () => undefined, finish: async () => undefined, discard: async () => undefined });
const decline = async (): Promise<null> => null;
const ignoreEvents = (): void => undefined;

/** Starts something that makes a code, and gives the code once it's there. */
function startWithCode(start: (onEvent: (event: TransferEvent) => void) => Promise<unknown>): Promise<{ code: string; ended: Promise<unknown> }> {
  return new Promise(resolve => {
    const ended: Promise<unknown> = start(event => {
      if (event.type === "codeReady") resolve({ code: event.code, ended });
    }).catch((error: unknown) => error);
  });
}

function startSending(signal?: AbortSignal): Promise<{ code: string; ended: Promise<unknown> }> {
  return startWithCode(onEvent => sendOverRelay({ siteURL, token: app.ownerToken, files, signal, onEvent }));
}

test("a finished transfer counts once, whichever side made the code", async () => {
  const sending = await startSending();
  await receiveOverRelay({ siteURL, code: sending.code, decide: accept, onEvent: ignoreEvents });
  await sending.ended;
  const asking = await startWithCode(onEvent => requestOverRelay({ siteURL, token: app.ownerToken, decide: accept, onEvent }));
  await answerRequestOverRelay({ siteURL, code: asking.code, files, onEvent: ignoreEvents });
  await asking.ended;
  expect(await stopAndRead()).toEqual({ finished: 2 });
});

test("a decline counts, from either side", async () => {
  const sending = await startSending();
  await receiveOverRelay({ siteURL, code: sending.code, decide: decline, onEvent: ignoreEvents });
  await sending.ended;
  const asking = await startWithCode(onEvent => requestOverRelay({ siteURL, token: app.ownerToken, decide: decline, onEvent }));
  await answerRequestOverRelay({ siteURL, code: asking.code, files, onEvent: ignoreEvents }).catch(() => undefined);
  await asking.ended;
  expect(await stopAndRead()).toEqual({ declined: 2 });
});

test("a cancel counts, from either side", async () => {
  for (const cancelsSender of [true, false]) {
    const controller = new AbortController();
    const sending = await startSending(cancelsSender ? controller.signal : undefined);
    const cancelInstead = async (): Promise<null> => {
      controller.abort();
      return new Promise(() => undefined);
    };
    const signal = cancelsSender ? undefined : controller.signal;
    await receiveOverRelay({ siteURL, code: sending.code, signal, decide: cancelInstead, onEvent: ignoreEvents }).catch(() => undefined);
    await sending.ended;
  }
  expect(await stopAndRead()).toEqual({ cancelled: 2 });
});

test("wrong codes and codes that nobody used count, but a code to receive files doesn't", async () => {
  const sending = await startSending();
  const [roomNumber] = sending.code.split("-");
  await receiveOverRelay({ siteURL, code: `${roomNumber}-zoo-zoo`, decide: decline, onEvent: ignoreEvents }).catch(() => undefined);
  await sending.ended;
  await receiveOverRelay({ siteURL, code: "18-zoo-zoo", decide: decline, onEvent: ignoreEvents }).catch(() => undefined);

  for (const role of ["sender", "receiver"] as const) {
    const client = await TestClient.connect(app);
    await client.claim(role);
    client.socket.close();
  }
  expect(await stopAndRead()).toEqual({ wrongCode: 2, nobodyJoined: 1 });
});

test("a transfer with no report counts as a lost connection, and only the side that made the code can report, once", async () => {
  const dropped = await TestClient.connectPair(app);
  dropped.sender.socket.terminate();

  const forged = await TestClient.connectPair(app);
  forged.receiver.sendJSON({ type: "report", outcome: "finished" });
  await expect.poll(() => forged.receiver.messages.at(-1)).toEqual({ type: "error", code: "protocolError" });

  const repeated = await TestClient.connectPair(app);
  repeated.sender.sendJSON({ type: "report", outcome: "finished" });
  repeated.sender.sendJSON({ type: "report", outcome: "finished" });
  await expect.poll(() => repeated.sender.messages.at(-1)).toEqual({ type: "error", code: "protocolError" });
  expect(await stopAndRead()).toEqual({ connectionLost: 2, finished: 1 });
});
