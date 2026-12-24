import { expect, test } from "vitest";
import { SEND_WINDOW_CHUNKS, SendWindow } from "./sendWindow";

function fill(window: SendWindow): void {
  for (let chunk = 0; chunk < SEND_WINDOW_CHUNKS; chunk++) {
    window.addChunk(10);
  }
}

test("closes when 128 chunks are out, and opens again when some are acknowledged", async () => {
  const window = new SendWindow();
  await window.waitForRoom();
  fill(window);

  let isOpen = false;
  const waiting = window.waitForRoom().then(() => (isOpen = true));
  await new Promise(resolve => setTimeout(resolve, 5));
  expect(isOpen).toBe(false);

  expect(window.acknowledge(3)).toBe(30);
  await waiting;
  expect(isOpen).toBe(true);
});

test("counts acknowledgements as a running total, and refuses one that can't be true", () => {
  const window = new SendWindow();
  fill(window);
  expect(window.acknowledge(10)).toBe(100);
  expect(window.acknowledge(12)).toBe(20);
  expect(() => window.acknowledge(12)).toThrow(/never sent/);
  expect(() => window.acknowledge(SEND_WINDOW_CHUNKS + 1)).toThrow(/never sent/);
});

test("lets go of a waiting sender when the session fails", async () => {
  const window = new SendWindow();
  fill(window);
  const waiting = window.waitForRoom();
  window.fail(new Error("gone"));
  await expect(waiting).rejects.toThrow("gone");
});
