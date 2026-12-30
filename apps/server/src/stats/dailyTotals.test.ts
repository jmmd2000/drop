import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDatabase } from "../store/database";
import { TotalsStore } from "../store/totalsStore";
import { DailyTotals } from "./dailyTotals";

let store: TotalsStore;
let totals: DailyTotals;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-03-10T23:59:30Z") });
  store = new TotalsStore(openDatabase(":memory:"));
  totals = new DailyTotals(store);
});

afterEach(() => {
  totals.stop();
  vi.useRealTimers();
});

test("what happened before midnight UTC counts for the day before, though it's saved after", () => {
  totals.add("finished");
  vi.advanceTimersByTime(40_000);
  totals.add("finished", 2);
  vi.advanceTimersByTime(60_000);
  expect(store.since("2026-03-10")).toEqual([
    { day: "2026-03-10", name: "finished", amount: 1 },
    { day: "2026-03-11", name: "finished", amount: 2 },
  ]);
});

test("a save that fails throws nothing, and the next one saves each count once", () => {
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
  totals.add("cancelled");
  vi.spyOn(store, "add").mockImplementationOnce(() => {
    throw new Error("The disk is full");
  });
  totals.save();
  totals.add("cancelled");
  totals.save();
  totals.save();
  expect(store.since("2026-03-10")).toEqual([{ day: "2026-03-10", name: "cancelled", amount: 2 }]);
});
