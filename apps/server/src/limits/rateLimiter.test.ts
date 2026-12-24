import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RateLimiter } from "./rateLimiter";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("allows events up to the limit for each key, and again after a minute", () => {
  const limiter = new RateLimiter(2);
  expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([true, true, false]);
  expect(limiter.allow("b")).toBe(true);

  vi.advanceTimersByTime(59_000);
  expect(limiter.allow("a")).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(limiter.allow("a")).toBe(true);
});
