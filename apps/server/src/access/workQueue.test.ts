import { expect, test } from "vitest";
import { WorkQueue } from "./workQueue";

test("runs a limited number at once, lets some wait, and refuses the rest", async () => {
  const queue = new WorkQueue(2, 1);
  const finish: (() => void)[] = [];
  const startWork = () => queue.run(() => new Promise<void>(resolve => finish.push(resolve)));

  const works = [startWork(), startWork(), startWork()];
  await Promise.resolve();
  expect(finish).toHaveLength(2);
  expect(queue.isFull).toBe(true);
  await expect(startWork()).rejects.toThrow(/no room/);

  finish[0]?.();
  await works[0];
  await expect.poll(() => finish.length).toBe(3);
  expect(queue.isFull).toBe(false);
  finish.forEach(finishOne => finishOne());
  await Promise.all(works);
});

test("makes room again after work that fails", async () => {
  const queue = new WorkQueue(1, 0);
  await expect(queue.run(() => Promise.reject(new Error("failed")))).rejects.toThrow("failed");
  await expect(queue.run(async () => "worked")).resolves.toBe("worked");
});
