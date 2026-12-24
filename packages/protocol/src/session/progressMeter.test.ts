import { expect, test } from "vitest";
import { ProgressMeter } from "./progressMeter";

function createMeter(totalBytes: number) {
  const clock = { time: 0 };
  return { clock, meter: new ProgressMeter(totalBytes, () => clock.time) };
}

test("gives the speed and the time left", () => {
  const { clock, meter } = createMeter(1000);
  clock.time = 1000;
  meter.add(100);
  clock.time = 2000;
  expect(meter.add(100)).toEqual({ doneBytes: 200, totalBytes: 1000, bytesPerSecond: 100, secondsLeft: 8 });
});

test("has no speed or time left before any time has passed", () => {
  const { meter } = createMeter(1000);
  expect(meter.add(100)).toMatchObject({ bytesPerSecond: 0, secondsLeft: null });
});

test("follows a change of speed within a few seconds", () => {
  const { clock, meter } = createMeter(100_000);
  for (let second = 1; second <= 10; second++) {
    clock.time = second * 1000;
    meter.add(1000);
  }
  let progress = meter.add(0);
  for (let second = 11; second <= 16; second++) {
    clock.time = second * 1000;
    progress = meter.add(10);
  }
  expect(progress.bytesPerSecond).toBe(10);
});

test("measures from the last bytes after a long gap", () => {
  const { clock, meter } = createMeter(1000);
  clock.time = 1000;
  meter.add(100);
  clock.time = 11_000;
  expect(meter.add(100).bytesPerSecond).toBe(10);
});
