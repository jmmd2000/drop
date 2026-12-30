import { PROTOCOL_VERSION, type TransferLimits } from "@drop/protocol/server";
import { afterEach, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: TestApp;

async function start(settings: Record<string, string> = {}, limits: Partial<TransferLimits> = {}): Promise<void> {
  app = await startTestApp(settings, limits);
}

afterEach(() => app.stop());

async function expectRefused(client: TestClient, code: string): Promise<void> {
  await expect.poll(() => client.isClosed).toBe(true);
  expect(client.messages.at(-1)).toEqual({ type: "error", code });
}

describe("pairing", () => {
  test("pairs a claim with the client that joins its room, and says how long the room lasts", async () => {
    await start({}, { sendCodeMinutes: 1 });
    const sender = await TestClient.connect(app);
    const receiver = await TestClient.connect(app);
    const roomNumber = await sender.claim();
    expect(sender.messages).toEqual([{ type: "claimed", roomNumber, expiresInMs: 60_000 }]);

    receiver.join(roomNumber);
    await expect.poll(() => receiver.messages).toEqual([{ type: "paired" }]);
    await expect.poll(() => sender.messages.at(-1)).toEqual({ type: "paired" });
    expect(app.hub.counts).toEqual({ connections: 2, waiting: 0, transfers: 1 });
  });

  test("lets a room be joined only once, even when two joins race", async () => {
    await start();
    const sender = await TestClient.connect(app);
    const joiners = [await TestClient.connect(app), await TestClient.connect(app)];
    const roomNumber = await sender.claim();
    for (const joiner of joiners) {
      joiner.join(roomNumber);
    }
    await expect.poll(() => joiners.map(joiner => joiner.messages.length)).toEqual([1, 1]);
    const answers = joiners.flatMap(joiner => joiner.messages);
    expect(answers).toContainEqual({ type: "paired" });
    expect(answers).toContainEqual({ type: "error", code: "notFound" });
  });

  test("frees the room when its owner leaves", async () => {
    await start();
    const sender = await TestClient.connect(app);
    const roomNumber = await sender.claim();
    sender.socket.close();
    await expect.poll(() => app.hub.counts.waiting).toBe(0);

    const receiver = await TestClient.connect(app);
    receiver.join(roomNumber);
    await expectRefused(receiver, "notFound");
  });

  test("tells the other side when a paired client leaves", async () => {
    await start();
    const sender = await TestClient.connect(app);
    const receiver = await TestClient.connect(app);
    receiver.join(await sender.claim());
    await expect.poll(() => app.hub.counts.transfers).toBe(1);

    receiver.socket.terminate();
    await expect.poll(() => sender.isClosed).toBe(true);
    expect(sender.messages.at(-1)).toEqual({ type: "peerLeft" });
    expect(app.hub.counts).toEqual({ connections: 0, waiting: 0, transfers: 0 });
  });
});

describe("asking for files", () => {
  test("pairs a request with someone who sends, who needs no sign-in, and gives it its own time limit", async () => {
    await start({}, { receiveCodeMinutes: 2 });
    const asker = await TestClient.connect(app);
    const roomNumber = await asker.claim("receiver");
    expect(asker.messages).toEqual([{ type: "claimed", roomNumber, expiresInMs: 120_000 }]);

    const sender = await TestClient.connect(app);
    sender.join(roomNumber, "sender");
    await expect.poll(() => sender.messages).toEqual([{ type: "paired" }]);
  });

  test.each([
    ["receiver", "sender"],
    ["sender", "receiver"],
  ] as const)("two of a kind (%s) are not paired, and the code still works after", async (role, otherRole) => {
    await start();
    const owner = await TestClient.connect(app);
    const roomNumber = await owner.claim(role);
    const sameKind = await TestClient.connect(app);
    sameKind.join(roomNumber, role);
    await expectRefused(sameKind, "sameRole");

    const otherKind = await TestClient.connect(app);
    otherKind.join(roomNumber, otherRole);
    await expect.poll(() => otherKind.messages).toEqual([{ type: "paired" }]);
  });

  test("a client from before roles can still send and receive", async () => {
    await start();
    const sender = await TestClient.connect(app);
    const receiver = await TestClient.connect(app);
    receiver.join(await sender.claim());
    await expect.poll(() => receiver.messages).toEqual([{ type: "paired" }]);
  });
});

describe("limits", () => {
  test("refuses a join as busy when every transfer slot is taken, and the code still works after", async () => {
    await start({ MAX_TRANSFERS: "1" });
    const firstSender = await TestClient.connect(app);
    const firstReceiver = await TestClient.connect(app);
    firstReceiver.join(await firstSender.claim());

    const secondSender = await TestClient.connect(app);
    const roomNumber = await secondSender.claim();
    const refused = await TestClient.connect(app);
    refused.join(roomNumber);
    await expectRefused(refused, "busy");

    firstSender.socket.close();
    await expect.poll(() => app.hub.counts.transfers).toBe(0);
    const accepted = await TestClient.connect(app);
    accepted.join(roomNumber);
    await expect.poll(() => accepted.messages).toEqual([{ type: "paired" }]);
  });

  test("refuses a claim as busy when every room is taken", async () => {
    await start({ MAX_WAITING_CODES: "1" });
    await (await TestClient.connect(app)).claim();
    const refused = await TestClient.connect(app);
    refused.sendClaim();
    await expectRefused(refused, "busy");
  });

  test("ends a code that nobody joins in time", async () => {
    await start({}, { sendCodeMinutes: 0.002 });
    const sender = await TestClient.connect(app);
    await sender.claim();
    await expectRefused(sender, "expired");
    expect(app.hub.counts.waiting).toBe(0);
  });

  test("closes a client that says nothing", async () => {
    await start({ FIRST_MESSAGE_SECONDS: "0.1" });
    await expectRefused(await TestClient.connect(app), "protocolError");
  });
});

describe("bad messages", () => {
  test.each([
    { name: "an older version", message: { type: "claim", version: PROTOCOL_VERSION - 1 }, code: "upgradeRequired" },
    { name: "a newer version with a message this server doesn't know", message: { type: "new", version: PROTOCOL_VERSION + 1 }, code: "upgradeRequired" },
    { name: "an unknown type", message: { type: "new", version: PROTOCOL_VERSION }, code: "protocolError" },
    { name: "a room number with a wrong check digit", message: { type: "join", version: PROTOCOL_VERSION, roomNumber: "76" }, code: "protocolError" },
  ])("refuses $name", async ({ message, code }) => {
    await start();
    const client = await TestClient.connect(app);
    client.sendJSON(message);
    await expectRefused(client, code);
  });

  test("refuses text that isn't JSON", async () => {
    await start();
    const client = await TestClient.connect(app);
    client.socket.send("hello");
    await expectRefused(client, "protocolError");
  });

  test("ends a waiting code whose owner sends anything more", async () => {
    await start();
    const client = await TestClient.connect(app);
    await client.claim();
    client.sendClaim();
    await expectRefused(client, "protocolError");
    expect(app.hub.counts.waiting).toBe(0);
  });
});
