import { reportError } from "../errorReporting";
import type { TotalName, TotalsStore } from "../store/totalsStore";
import { dayOf } from "./day";

const SAVE_EVERY_MS = 60_000;

/**
 * Counts what happens each day. Counts wait in memory and are saved together, so a flood of refused clients
 * can't keep the disk busy.
 */
export class DailyTotals {
  private readonly store: TotalsStore;
  private readonly saveTimer: NodeJS.Timeout;
  /** Whole days are kept apart, because a save can come after midnight. */
  private unsaved = new Map<string, Map<TotalName, number>>();

  constructor(store: TotalsStore) {
    this.store = store;
    this.saveTimer = setInterval(() => this.save(), SAVE_EVERY_MS);
  }

  add(name: TotalName, amount = 1): void {
    const day = dayOf(Date.now());
    const counts = this.unsaved.get(day) ?? new Map<TotalName, number>();
    counts.set(name, (counts.get(name) ?? 0) + amount);
    this.unsaved.set(day, counts);
  }

  /** Adds up everything from this day on. */
  since(day: string): Map<TotalName, number> {
    this.save();
    const sums = new Map<TotalName, number>();
    for (const { name, amount } of this.store.since(day)) sums.set(name, (sums.get(name) ?? 0) + amount);
    return sums;
  }

  /** A failure must not touch a transfer, so what couldn't be saved waits for the next time. */
  save(): void {
    if (this.unsaved.size === 0) return;
    const totals = [...this.unsaved].flatMap(([day, counts]) => [...counts].map(([name, amount]) => ({ day, name, amount })));
    try {
      this.store.add(totals);
      this.unsaved = new Map();
    } catch (error) {
      reportError("totalsNotSaved", error);
    }
  }

  stop(): void {
    clearInterval(this.saveTimer);
    this.save();
  }
}
