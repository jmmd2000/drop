import { randomBytes } from "node:crypto";
import { MAX_FRAME_BYTES } from "@drop/protocol/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";
import { TestClient } from "../testing/testClient";
import { HOLD_ABOVE_BYTES } from "./pipe";

/** Far more than the system's own socket buffers can hide. */
const FLOOD_MESSAGES = 1000;

let app: RunningApp;
let sender: TestClient;
let receiver: TestClient;

beforeEach(async () => {
  app = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0" }));
  ({ sender, receiver } = await TestClient.connectPair(app));
});

afterEach(() => app.stop());

/** Sends a flood to a receiver that has stopped reading, and waits until the server holds the sender. */
async function holdSender(): Promise<void> {
  receiver.socket.pause();
  const message = Buffer.alloc(MAX_FRAME_BYTES);
  for (let index = 0; index < FLOOD_MESSAGES; index++) {
    message.writeUInt32BE(index);
    sender.socket.send(Buffer.from(message));
  }
  await expect.poll(() => app.hub.waitingBytes).toBeGreaterThan(HOLD_ABOVE_BYTES);
}

describe("forwarding", () => {
  test("passes binary messages both ways, unchanged and in order", async () => {
    const messages = [randomBytes(1), randomBytes(500), randomBytes(MAX_FRAME_BYTES)];
    for (const message of messages) {
      sender.socket.send(message);
      receiver.socket.send(message);
    }
    await expect.poll(() => receiver.binaryMessages.length).toBe(3);
    await expect.poll(() => sender.binaryMessages.length).toBe(3);
    expect(Buffer.concat(receiver.binaryMessages).equals(Buffer.concat(messages))).toBe(true);
    expect(Buffer.concat(sender.binaryMessages).equals(Buffer.concat(messages))).toBe(true);
  });

  test("delivers everything already sent before it tells the receiver that the sender left", async () => {
    for (let index = 0; index < 50; index++) {
      sender.socket.send(randomBytes(MAX_FRAME_BYTES));
    }
    sender.socket.close();
    await expect.poll(() => receiver.isClosed).toBe(true);
    expect(receiver.binaryMessages).toHaveLength(50);
    expect(receiver.messages.at(-1)).toEqual({ type: "peerLeft" });
  });
});

describe("a receiver that stops reading", () => {
  test("holds the sender, so the server never holds more than a fixed amount", async () => {
    await holdSender();
    let mostWaitingBytes = 0;
    for (let check = 0; check < 50; check++) {
      mostWaitingBytes = Math.max(mostWaitingBytes, app.hub.waitingBytes);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    // Messages that ws had already read when the sender was held still go through.
    expect(mostWaitingBytes).toBeLessThan(HOLD_ABOVE_BYTES + 2 * MAX_FRAME_BYTES);

    receiver.socket.resume();
    await expect.poll(() => receiver.binaryMessages.length, { timeout: 10_000 }).toBe(FLOOD_MESSAGES);
    expect(receiver.binaryMessages.map(message => message.readUInt32BE())).toEqual(Array.from({ length: FLOOD_MESSAGES }, (_, index) => index));
  });

  test("lets go of a held sender at once when the receiver leaves", async () => {
    await holdSender();
    receiver.socket.terminate();
    await expect.poll(() => sender.isClosed).toBe(true);
    expect(sender.messages.at(-1)).toEqual({ type: "peerLeft" });
  });

  test("lets go of a held sender at once when the transfer ends and the receiver is still connected", async () => {
    await holdSender();
    receiver.socket.send("a text message, which ends the transfer");
    await expect.poll(() => sender.isClosed).toBe(true);
    expect(sender.messages.at(-1)).toEqual({ type: "peerLeft" });
  });
});

describe("messages that aren't allowed", () => {
  test("a text message after pairing ends the transfer", async () => {
    sender.socket.send("hello");
    await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
    expect(sender.messages.at(-1)).toEqual({ type: "error", code: "protocolError" });
    expect(receiver.messages.at(-1)).toEqual({ type: "peerLeft" });
  });

  test("an oversized message ends the transfer and is not passed on", async () => {
    sender.socket.send(Buffer.alloc(MAX_FRAME_BYTES + 1));
    await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
    expect(receiver.binaryMessages).toHaveLength(0);
    expect(receiver.messages.at(-1)).toEqual({ type: "peerLeft" });
  });

  test("a binary message before pairing closes the client", async () => {
    const client = await TestClient.connect(app);
    client.socket.send(Buffer.alloc(10));
    await expect.poll(() => client.isClosed).toBe(true);
    expect(client.messages).toEqual([{ type: "error", code: "protocolError" }]);
  });
});
