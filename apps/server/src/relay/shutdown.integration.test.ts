import { PROTOCOL_VERSION } from "@drop/protocol/server";
import { afterEach, describe, expect, test } from "vitest";
import type { RunningApp } from "../app";
import { startTestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: RunningApp;

afterEach(() => app.stop());

async function expectRefused(client: TestClient, code: string): Promise<void> {
  await expect.poll(() => client.isClosed).toBe(true);
  expect(client.messages.at(-1)).toEqual({ type: "error", code });
}

describe("stopping", () => {
  test("lets a running transfer finish, ends waiting codes, and takes nothing new", async () => {
    app = await startTestApp();
    const { sender, receiver } = await TestClient.connectPair(app);
    const waiting = await TestClient.connect(app);
    await waiting.claim();
    const alreadyOpen = await TestClient.connect(app);

    const draining = app.hub.drain(10_000);
    await expectRefused(waiting, "serverStopping");
    alreadyOpen.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
    await expectRefused(alreadyOpen, "serverStopping");

    sender.socket.send(Buffer.from("still going"));
    await expect.poll(() => receiver.binaryMessages.map(String)).toEqual(["still going"]);
    sender.socket.close();
    await draining;
    expect(app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
  });

  test("ends a transfer that doesn't finish in time, and tells both sides why", async () => {
    app = await startTestApp();
    const { sender, receiver } = await TestClient.connectPair(app);
    await app.hub.drain(100);
    await expectRefused(sender, "serverStopping");
    await expectRefused(receiver, "serverStopping");
  });
});

test("a paused relay refuses new transfers, and the rest still works", async () => {
  app = await startTestApp({ RELAY_PAUSED: "true" });
  const sender = await TestClient.connect(app);
  sender.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
  await expectRefused(sender, "paused");
  const receiver = await TestClient.connect(app);
  receiver.join("18");
  await expectRefused(receiver, "paused");

  const response = await fetch(`http://localhost:${app.port}/api/health`);
  expect(response.status).toBe(200);
});
