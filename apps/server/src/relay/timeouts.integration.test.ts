import { MAX_FRAME_BYTES } from "@drop/protocol/server";
import { afterEach, describe, expect, test } from "vitest";
import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";
import { startSlowProxy, type SlowProxy } from "../testing/slowProxy";
import { TestClient } from "../testing/testClient";

let app: RunningApp;
let proxy: SlowProxy | undefined;

async function start(settings: Record<string, string>): Promise<void> {
  app = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0", ...settings }));
}

afterEach(async () => {
  proxy?.stop();
  proxy = undefined;
  await app.stop();
});

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

describe("the heartbeat", () => {
  test("keeps a quiet client that answers, and drops one that doesn't", async () => {
    await start({ HEARTBEAT_SECONDS: "0.1" });
    const alive = await TestClient.connect(app);
    const silent = await TestClient.connect(app, { autoPong: false });
    await alive.claim();
    await silent.claim();

    await expect.poll(() => silent.isClosed).toBe(true);
    await wait(300);
    expect(alive.isClosed).toBe(false);
    expect(app.hub.counts).toMatchObject({ connections: 1, waiting: 1 });
  });

  test("keeps a sender whose one message takes longer than several pings to arrive", async () => {
    await start({ HEARTBEAT_SECONDS: "0.1" });
    proxy = await startSlowProxy(app.port, "upload", 100_000);
    const receiver = await TestClient.connect(app);
    const sender = await TestClient.connect(proxy);
    receiver.join(await sender.claim());
    await expect.poll(() => sender.messages.at(-1)).toEqual({ type: "paired" });

    sender.socket.send(Buffer.alloc(MAX_FRAME_BYTES));
    await expect.poll(() => receiver.binaryMessages.length, { timeout: 3000 }).toBe(1);
  });

  test("keeps a receiver that is slow to take its data, and the sender that is held for it", async () => {
    await start({ HEARTBEAT_SECONDS: "0.1" });
    proxy = await startSlowProxy(app.port, "download", 2_000_000);
    const sender = await TestClient.connect(app);
    const receiver = await TestClient.connect(proxy);
    receiver.join(await sender.claim());
    await expect.poll(() => sender.messages.at(-1)).toEqual({ type: "paired" });

    for (let index = 0; index < 500; index++) {
      sender.socket.send(Buffer.alloc(MAX_FRAME_BYTES));
    }
    await wait(1500);
    expect(app.hub.waitingBytes).toBeGreaterThan(0);
    expect(app.hub.counts).toMatchObject({ connections: 2, transfers: 1 });
  });
});

describe("a transfer", () => {
  test("ends for both sides when nothing moves for too long, but not while data moves", async () => {
    await start({ TRANSFER_IDLE_SECONDS: "0.2" });
    const { sender, receiver } = await TestClient.connectPair(app);
    for (let index = 0; index < 5; index++) {
      sender.socket.send(Buffer.alloc(10));
      await wait(100);
    }
    expect(app.hub.counts.transfers).toBe(1);

    await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
    expect(sender.messages.at(-1)).toEqual({ type: "error", code: "transferIdle" });
    expect(receiver.messages.at(-1)).toEqual({ type: "error", code: "transferIdle" });
    expect(app.hub.counts.transfers).toBe(0);
  });

  test("ends for both sides when it takes too long, even while data moves", async () => {
    await start({ TRANSFER_MAX_SECONDS: "0.3" });
    const { sender, receiver } = await TestClient.connectPair(app);
    const sending = setInterval(() => sender.socket.send(Buffer.alloc(10)), 20);
    await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
    clearInterval(sending);
    expect(receiver.messages.at(-1)).toEqual({ type: "error", code: "transferTooLong" });
  });
});
