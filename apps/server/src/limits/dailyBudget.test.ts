import { expect, test } from "vitest";
import { openDatabase } from "../store/database";
import { UsageStore } from "../store/usageStore";
import { DailyBudget } from "./dailyBudget";

const HOUR_MS = 3_600_000;

function createBudget({ limitPerKey = 1000, totalLimit = 1000 } = {}) {
  const clock = { time: Date.parse("2026-03-10T22:30:00Z") };
  const store = new UsageStore(openDatabase(":memory:"));
  const create = () => new DailyBudget(limitPerKey, totalLimit, store, () => clock.time);
  return { clock, store, create, budget: create() };
}

test("limits each key and the total, and takes nothing for what it refuses", () => {
  const { budget } = createBudget({ limitPerKey: 60, totalLimit: 100 });
  expect(budget.spend("a", 60)).toBe(true);
  expect(budget.spend("a", 1)).toBe(false);
  expect(budget.hasRoom("a")).toBe(false);
  expect(budget.spend("b", 41)).toBe(false);
  expect(budget.spend("b", 40)).toBe(true);
  expect(budget.hasRoom("c")).toBe(false);
});

test("starts again at midnight UTC, and saves what moved before then under the old day", () => {
  const { budget, clock, store } = createBudget();
  budget.spend("a", 1000);
  clock.time += HOUR_MS;
  expect(budget.hasRoom("a")).toBe(false);
  clock.time += HOUR_MS;
  expect(budget.spend("a", 300)).toBe(true);
  budget.save();
  expect([store.bytesOn("2026-03-10"), store.bytesOn("2026-03-11")]).toEqual([1000, 300]);
});

test("counts what was saved earlier the same day, and saves each byte once", () => {
  const { budget, store, create } = createBudget();
  budget.spend("a", 400);
  budget.save();
  budget.save();
  budget.spend("a", 200);
  budget.save();
  expect(store.bytesOn("2026-03-10")).toBe(600);

  const afterRestart = create();
  expect(afterRestart.spend("a", 401)).toBe(false);
  expect(afterRestart.spend("a", 400)).toBe(true);
});
