import { expect, test } from "vitest";
import { SpeedLimit } from "./speedLimit";

function createLimit(bytesPerSecond: number) {
  const clock = { time: 0 };
  return { clock, limit: new SpeedLimit(bytesPerSecond, () => clock.time) };
}

test("lets a short burst through, then asks for a wait that matches what was taken", () => {
  const { clock, limit } = createLimit(1000);
  expect(limit.take(250)).toBe(0);
  expect(limit.take(500)).toBe(500);
  clock.time = 200;
  expect(limit.take(0)).toBeCloseTo(300);
});

test("holds everyone who shares it to one speed", () => {
  const { clock, limit } = createLimit(1000);
  let sentBytes = 0;
  for (; clock.time < 10_000; clock.time += 100) {
    for (let transfer = 0; transfer < 3; transfer++) {
      if (limit.take(0) > 0) continue;
      limit.take(100);
      sentBytes += 100;
    }
  }
  expect(sentBytes).toBeGreaterThan(9900);
  expect(sentBytes).toBeLessThan(10_500);
});

test("doesn't save up more than one burst while nothing is sent", () => {
  const { clock, limit } = createLimit(1000);
  clock.time = 60_000;
  expect(limit.take(1250)).toBe(1000);
});
