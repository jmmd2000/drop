import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TransferLimits } from "@drop/protocol/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: TestApp;

/** Starts behind a proxy, so each test client can have its own address. */
async function start(settings: Record<string, string | undefined>, limits: Partial<TransferLimits> = {}): Promise<void> {
  app = await startTestApp({ TRUSTED_PROXIES: "1", ...settings }, limits);
}

afterEach(() => app.stop());

function connectFrom(forwardedFor: string): Promise<TestClient> {
  return TestClient.connect(app, { headers: { "x-forwarded-for": forwardedFor } });
}

/** Sends a join, waits for the answer, and gives its type or its error code. */
async function join(address: string, roomNumber: string): Promise<string> {
  const client = await connectFrom(address);
  client.join(roomNumber);
  await expect.poll(() => client.messages.length).toBe(1);
  const [answer] = client.messages;
  client.socket.terminate();
  return answer?.type === "error" ? answer.code : (answer?.type ?? "nothing");
}

describe("joins", () => {
  test("are limited for each address, and a made-up forwarded address doesn't help", async () => {
    await start({ JOINS_PER_MINUTE_PER_ADDRESS: "2" });
    expect(await join("6.6.6.1, 1.1.1.1", "18")).toBe("notFound");
    expect(await join("6.6.6.2, 1.1.1.1", "18")).toBe("notFound");
    expect(await join("6.6.6.3, 1.1.1.1", "18")).toBe("rateLimited");
    expect(await join("2.2.2.2", "18")).toBe("notFound");
  });

  test("are limited over everyone, and a refused one leaves the code working", async () => {
    await start({ JOINS_PER_MINUTE: "1" });
    const first = await connectFrom("1.1.1.1");
    const second = await connectFrom("1.1.1.2");
    const firstRoom = await first.claim();
    const secondRoom = await second.claim();

    expect(await join("2.2.2.1", firstRoom)).toBe("paired");
    expect(await join("2.2.2.2", secondRoom)).toBe("rateLimited");
    expect(app.hub.counts.waiting).toBe(1);
  });

  test("of numbers that nobody is waiting on don't use up the limit over everyone", async () => {
    await start({ JOINS_PER_MINUTE: "1" });
    const sender = await connectFrom("1.1.1.1");
    const roomNumber = await sender.claim();
    const emptyRoom = roomNumber === "18" ? "26" : "18";
    for (let attempt = 1; attempt <= 5; attempt++) {
      expect(await join(`3.3.3.${attempt}`, emptyRoom)).toBe("notFound");
    }
    expect(await join("2.2.2.2", roomNumber)).toBe("paired");
  });
});

test("claims are limited for each address", async () => {
  await start({ CLAIMS_PER_MINUTE_PER_ADDRESS: "1" });
  await (await connectFrom("1.1.1.1")).claim();
  const refused = await connectFrom("1.1.1.1");
  refused.sendClaim();
  await expect.poll(() => refused.messages).toEqual([{ type: "error", code: "rateLimited" }]);
  await expect((await connectFrom("2.2.2.2")).claim()).resolves.toMatch(/^\d+$/);
});

describe("connections", () => {
  test.each([
    { limit: "from one address", settings: { MAX_CONNECTIONS_PER_ADDRESS: "2" }, addresses: ["1.1.1.1", "1.1.1.1", "1.1.1.1"] },
    { limit: "in all", settings: { MAX_CONNECTIONS: "2" }, addresses: ["1.1.1.1", "2.2.2.2", "3.3.3.3"] },
  ])("$limit are capped, and one that closes makes room", async ({ settings, addresses }) => {
    await start(settings, { maxGBPerDay: 0.00015 });
    const [firstAddress = "", secondAddress = "", thirdAddress = ""] = addresses;
    const first = await connectFrom(firstAddress);
    await connectFrom(secondAddress);
    const refused = await connectFrom(thirdAddress);
    await expect.poll(() => refused.isClosed).toBe(true);
    expect(refused.messages).toEqual([{ type: "error", code: "rateLimited" }]);

    first.socket.close();
    await expect.poll(() => app.hub.counts.connections).toBe(1);
    await expect((await connectFrom(thirdAddress)).claim()).resolves.toMatch(/^\d+$/);
  });

  test("with no forwarded address are refused when a proxy is expected", async () => {
    await start({});
    const attempt = TestClient.connect(app);
    await expect(attempt).rejects.toThrow("400");
    expect(app.hub.counts.connections).toBe(0);
  });
});

test("the health check still answers without a forwarded address", async () => {
  await start({});
  const response = await fetch(`http://localhost:${app.port}/api/health`);
  expect(response.status).toBe(200);
});

describe("a transfer", () => {
  const message = Buffer.alloc(50_000);

  async function connectPair(settings: Record<string, string | undefined>, limits: Partial<TransferLimits> = {}): Promise<{ sender: TestClient; receiver: TestClient }> {
    await start({ TRUSTED_PROXIES: "0", ...settings }, limits);
    return TestClient.connectPair(app);
  }

  test.each([
    { name: "its own speed", settings: {}, limits: { maxMBPerSecond: 2 } },
    { name: "the speed for everyone", settings: { MAX_BYTES_PER_SECOND: "2000000" }, limits: {} },
  ])("keeps to $name, and the server still holds only a little", async ({ settings, limits }) => {
    const { sender, receiver } = await connectPair(settings, limits);
    const startedAt = performance.now();
    let mostWaitingBytes = 0;
    for (let index = 0; index < 60; index++) {
      sender.socket.send(message);
    }
    await expect
      .poll(
        () => {
          mostWaitingBytes = Math.max(mostWaitingBytes, app.hub.waitingBytes);
          return receiver.binaryMessages.length;
        },
        { timeout: 5000, interval: 10 }
      )
      .toBe(60);
    // 3 MB at 2 MB a second takes 1.5 seconds, less the quarter of a second that can go at once.
    expect(performance.now() - startedAt).toBeGreaterThan(1000);
    expect(mostWaitingBytes).toBeLessThan(1_000_000);
  });

  test("over its byte limit ends for both sides, and never passes on more than the limit", async () => {
    const { sender, receiver } = await connectPair({}, { maxGBPerTransfer: 0.00012 });
    for (let index = 0; index < 3; index++) {
      sender.socket.send(message);
    }
    await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
    expect(receiver.binaryMessages).toHaveLength(2);
    expect(sender.messages.at(-1)).toEqual({ type: "error", code: "transferTooBig" });
    expect(receiver.messages.at(-1)).toEqual({ type: "error", code: "transferTooBig" });
  });
});

describe("the daily limit", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "drop-data-"));
  });

  afterEach(() => rm(folder, { recursive: true }));

  test("survives a restart, even for a transfer that was still running", async () => {
    const settings = { TRUSTED_PROXIES: "0", DATABASE_PATH: path.join(folder, "drop.sqlite") };
    await start(settings, { maxGBPerDay: 0.00015 });
    const { sender, receiver } = await TestClient.connectPair(app);
    sender.socket.send(Buffer.alloc(50_000));
    sender.socket.send(Buffer.alloc(50_000));
    await expect.poll(() => receiver.binaryMessages.length).toBe(2);
    await app.stop();

    await start(settings, { maxGBPerDay: 0.00015 });
    const next = await TestClient.connectPair(app);
    next.sender.socket.send(Buffer.alloc(50_000));
    next.sender.socket.send(Buffer.alloc(1));
    await expect.poll(() => next.sender.isClosed && next.receiver.isClosed).toBe(true);
    expect(next.receiver.binaryMessages).toHaveLength(1);
    expect(next.sender.messages.at(-1)).toEqual({ type: "error", code: "dailyLimitReached" });
    expect(next.receiver.messages.at(-1)).toEqual({ type: "error", code: "dailyLimitReached" });
  });

  test("refuses a new code once it's used up", async () => {
    await start({ TRUSTED_PROXIES: "0" }, { maxGBPerDayPerAddress: 0.00000001 });
    const { sender, receiver } = await TestClient.connectPair(app);
    sender.socket.send(Buffer.alloc(10));
    await expect.poll(() => receiver.binaryMessages.length).toBe(1);

    const refused = await TestClient.connect(app);
    refused.sendClaim();
    await expect.poll(() => refused.messages).toEqual([{ type: "error", code: "dailyLimitReached" }]);
  });
});
