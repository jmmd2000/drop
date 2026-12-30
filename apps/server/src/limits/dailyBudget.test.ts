import { expect, test } from "vitest";
import { openDatabase } from "../store/database";
import { UsageStore } from "../store/usageStore";
import { DailyBudget } from "./dailyBudget";

const HOUR_MS = 3_600_000;

const LIMITS = { bytesPerKey: 1000, totalBytes: 1000 };

function createBudget() {
  const clock = { time: Date.parse("2026-03-10T22:30:00Z") };
  const store = new UsageStore(openDatabase(":memory:"));
  const create = () => new DailyBudget(store, () => clock.time);
  return { clock, store, create, budget: create() };
}

test("limits each key and the total, and takes nothing for what it refuses", () => {
  const { budget } = createBudget();
  const limits = { bytesPerKey: 60, totalBytes: 100 };
  expect(budget.spend("a", 60, limits)).toBe(true);
  expect(budget.spend("a", 1, limits)).toBe(false);
  expect(budget.hasRoom("a", limits)).toBe(false);
  expect(budget.spend("b", 41, limits)).toBe(false);
  expect(budget.spend("b", 40, limits)).toBe(true);
  expect(budget.hasRoom("c", limits)).toBe(false);
});

test("starts again at midnight UTC, and saves what moved before then under the old day", () => {
  const { budget, clock, store } = createBudget();
  budget.spend("a", 1000, LIMITS);
  clock.time += HOUR_MS;
  expect(budget.hasRoom("a", LIMITS)).toBe(false);
  clock.time += HOUR_MS;
  expect(budget.spend("a", 300, LIMITS)).toBe(true);
  budget.save();
  expect([store.bytesOn("2026-03-10"), store.bytesOn("2026-03-11")]).toEqual([1000, 300]);
});

test("counts what was saved earlier the same day, and saves each byte once", () => {
  const { budget, store, create } = createBudget();
  budget.spend("a", 400, LIMITS);
  budget.save();
  budget.save();
  budget.spend("a", 200, LIMITS);
  budget.save();
  expect(store.bytesOn("2026-03-10")).toBe(600);

  const afterRestart = create();
  expect(afterRestart.spend("a", 401, LIMITS)).toBe(false);
  expect(afterRestart.spend("a", 400, LIMITS)).toBe(true);
});
