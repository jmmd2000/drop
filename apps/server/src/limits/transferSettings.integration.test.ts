import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEFAULT_LIMITS } from "@drop/protocol/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";
import { OWNER_PASSWORD, startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: TestApp;
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-data-"));
  app = await startTestApp({ DATABASE_PATH: path.join(folder, "drop.sqlite") });
});

afterEach(async () => {
  await app.stop();
  await rm(folder, { recursive: true });
});

function put(address: string, body: unknown, token = app.ownerToken): Promise<Response> {
  return fetch(`http://localhost:${app.port}/api/transfers/${address}`, {
    method: "PUT",
    headers: { origin: "http://localhost", "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

test("only the owner can see or change them", async () => {
  expect((await fetch(`http://localhost:${app.port}/api/transfers/status`)).status).toBe(401);
  expect((await put("paused", { isPaused: true }, "made.up")).status).toBe(401);
  expect((await put("limits", { ...DEFAULT_LIMITS, maxGBPerTransfer: 1 }, "made.up")).status).toBe(401);
  expect(app.transferSettings).toMatchObject({ isPaused: false, limits: DEFAULT_LIMITS });
});

test.each([
  { maxGBPerTransfer: 0 },
  { maxGBPerTransfer: 1.5 },
  { sendCodeMinutes: 1441 },
  { receiveCodeMinutes: 4 },
  { maxGBPerDay: 49 },
  // The server moves 83 MB a second in all.
  { maxMBPerSecond: 84 },
])("a limit outside its range is refused: %j", async change => {
  expect((await put("limits", { ...DEFAULT_LIMITS, ...change })).status).toBe(400);
  expect(app.transferSettings.limits).toEqual(DEFAULT_LIMITS);
});

test("a change counts for the next code and survives a restart, and a running transfer goes on as it was", async () => {
  const { sender, receiver } = await TestClient.connectPair(app);
  const limits = { ...DEFAULT_LIMITS, sendCodeMinutes: 3 };
  expect((await put("limits", limits)).status).toBe(200);
  const next = await TestClient.connect(app);
  await next.claim();
  expect(next.messages).toMatchObject([{ type: "claimed", expiresInMs: 180_000 }]);

  // Less than what the running transfer is about to send.
  app.transferSettings.setLimits({ ...limits, maxGBPerTransfer: 0.000001, maxGBPerDay: 0.000001 });
  expect((await put("paused", { isPaused: true })).status).toBe(200);
  sender.socket.send(Buffer.alloc(5000));
  await expect.poll(() => receiver.binaryMessages.length).toBe(1);

  expect((await put("limits", limits)).status).toBe(200);
  await app.stop();
  const restarted: RunningApp = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0", OWNER_PASSWORD, DATABASE_PATH: path.join(folder, "drop.sqlite") }));
  app = { ...restarted, ownerToken: "" };
  expect(app.transferSettings).toMatchObject({ isPaused: true, limits });
});
