import { expect, test } from "vitest";
import { AsyncQueue } from "./asyncQueue";

test("items that arrived before a failure can still be read", async () => {
  const queue = new AsyncQueue<number>();
  queue.push(1);
  queue.fail(new Error("gone"));
  queue.push(2);
  await expect(queue.next()).resolves.toBe(1);
  await expect(queue.next()).rejects.toThrow("gone");
});

test("a queue over its limit fails, so a flood can't fill the memory", async () => {
  const queue = new AsyncQueue<number>(2);
  for (const item of [1, 2, 3]) {
    queue.push(item);
  }
  await queue.next();
  await queue.next();
  await expect(queue.next()).rejects.toMatchObject({ code: "corrupt" });
});
