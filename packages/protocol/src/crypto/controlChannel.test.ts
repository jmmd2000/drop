import { describe, expect, test } from "vitest";
import { decodeFrame, type ControlFrame } from "../format/frames";
import { ControlOpener, ControlSealer } from "./controlChannel";
import { deriveSessionKeys } from "./sessionKeys";

interface Note {
  type: "note";
  text: string;
}

function parseNote(value: unknown): Note {
  if (typeof value === "object" && value !== null && "type" in value && value.type === "note" && "text" in value && typeof value.text === "string") {
    return { type: "note", text: value.text };
  }
  throw new Error("Not a note");
}

function decodeControlFrame(bytes: Uint8Array<ArrayBuffer>): ControlFrame {
  const frame = decodeFrame(bytes);
  if (frame.type !== "control") throw new Error("Not a control frame");
  return frame;
}

async function newChannel() {
  const keys = await deriveSessionKeys(crypto.getRandomValues(new Uint8Array(16)));
  return {
    keys,
    sealer: new ControlSealer<Note>(keys.controlFromSender),
    opener: new ControlOpener<Note>(keys.controlFromSender, parseNote),
  };
}

const note = (text: string): Note => ({ type: "note", text });

describe("control messages", () => {
  test("arrive in order with the same content", async () => {
    const { sealer, opener } = await newChannel();
    for (const text of ["first", "second", "third"]) {
      const frame = await sealer.seal(note(text));
      await expect(opener.open(decodeControlFrame(frame))).resolves.toEqual(note(text));
    }
  });

  test("fail when repeated", async () => {
    const { sealer, opener } = await newChannel();
    const frame = decodeControlFrame(await sealer.seal(note("once")));
    await opener.open(frame);
    await expect(opener.open(frame)).rejects.toThrow(/out of order/);
  });

  test("fail when one goes missing", async () => {
    const { sealer, opener } = await newChannel();
    await sealer.seal(note("lost"));
    const second = decodeControlFrame(await sealer.seal(note("second")));
    await expect(opener.open(second)).rejects.toThrow(/out of order/);
  });

  test("fail when they arrive in the wrong order", async () => {
    const { sealer, opener } = await newChannel();
    await sealer.seal(note("first"));
    const second = decodeControlFrame(await sealer.seal(note("second")));
    await expect(opener.open(second)).rejects.toThrow(/out of order/);
  });

  test("open only once when the same frame is opened twice at the same moment", async () => {
    const { sealer, opener } = await newChannel();
    const frame = decodeControlFrame(await sealer.seal(note("once")));
    const results = await Promise.allSettled([opener.open(frame), opener.open(frame)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  });

  test("fail when any single byte of the frame changes", async () => {
    const { keys, sealer } = await newChannel();
    const frame = await sealer.seal(note("check every byte"));
    let failures = 0;
    for (let index = 0; index < frame.length; index++) {
      const changed = frame.slice();
      changed[index] = (changed[index] ?? 0) ^ 0x01;
      const opener = new ControlOpener<Note>(keys.controlFromSender, parseNote);
      try {
        await opener.open(decodeControlFrame(changed));
      } catch {
        failures += 1;
      }
    }
    expect(failures).toBe(frame.length);
  });

  test("fail when opened with the other direction's key", async () => {
    const { keys, sealer } = await newChannel();
    const opener = new ControlOpener<Note>(keys.controlFromReceiver, parseNote);
    const frame = decodeControlFrame(await sealer.seal(note("wrong way")));
    await expect(opener.open(frame)).rejects.toThrow(/failed its check/);
  });

  test("refuse a message over 64,000 bytes of JSON", async () => {
    const { sealer } = await newChannel();
    await expect(sealer.seal(note("x".repeat(64_000)))).rejects.toThrow(/too big/);
  });

  test("fail when the message doesn't match what the caller expects", async () => {
    const { keys } = await newChannel();
    const sealer = new ControlSealer<{ type: string }>(keys.controlFromSender);
    const opener = new ControlOpener<Note>(keys.controlFromSender, parseNote);
    const frame = decodeControlFrame(await sealer.seal({ type: "other" }));
    await expect(opener.open(frame)).rejects.toThrow(/not one this side can read/);
  });
});
