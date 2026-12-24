import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RateLimiter } from "./rateLimiter";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("allows events up to the limit for each key, and again when the time is up", () => {
  const limiter = new RateLimiter(2, 60_000);
  expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([true, true, false]);
  expect(limiter.allow("b")).toBe(true);

  vi.advanceTimersByTime(59_000);
  expect(limiter.allow("a")).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(limiter.allow("a")).toBe(true);
});

test("a reset key starts again, and gets its full time", () => {
  const limiter = new RateLimiter(1, 60_000);
  limiter.allow("a");
  vi.advanceTimersByTime(50_000);
  limiter.reset("a");
  expect(limiter.allow("a")).toBe(true);
  vi.advanceTimersByTime(50_000);
  expect(limiter.allow("a")).toBe(false);
});
