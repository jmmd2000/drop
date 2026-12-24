import { reportError } from "../errorReporting";
import type { UsageStore } from "../store/usageStore";

function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Caps how many bytes the relay moves in a day, for each address and in all. A day ends at midnight UTC.
 * The total is saved, so a restart doesn't start it again. Addresses are never saved, so their counts do start again.
 */
export class DailyBudget {
  private readonly limitPerKey: number;
  private readonly totalLimit: number;
  private readonly store: UsageStore;
  private readonly now: () => number;
  private readonly bytesByKey = new Map<string, number>();
  private day: string;
  private totalBytes: number;
  private unsavedBytes = 0;

  constructor(limitPerKey: number, totalLimit: number, store: UsageStore, now: () => number = Date.now) {
    this.limitPerKey = limitPerKey;
    this.totalLimit = totalLimit;
    this.store = store;
    this.now = now;
    this.day = dayOf(now());
    this.totalBytes = store.bytesOn(this.day);
  }

  /** Whether this key can still move something today. */
  hasRoom(key: string): boolean {
    this.startNewDayIfDue();
    return this.totalBytes < this.totalLimit && (this.bytesByKey.get(key) ?? 0) < this.limitPerKey;
  }

  /** Takes bytes from today's budget. Returns false, and takes nothing, when there isn't enough left. */
  spend(key: string, bytes: number): boolean {
    this.startNewDayIfDue();
    const keyBytes = (this.bytesByKey.get(key) ?? 0) + bytes;
    if (keyBytes > this.limitPerKey || this.totalBytes + bytes > this.totalLimit) return false;
    this.bytesByKey.set(key, keyBytes);
    this.totalBytes += bytes;
    this.unsavedBytes += bytes;
    return true;
  }

  /** Saves what has moved since the last save. A failure must not stop the transfers that are running, so the next save tries again. */
  save(): void {
    if (this.unsavedBytes === 0) return;
    try {
      this.store.addBytes(this.day, this.unsavedBytes);
      this.unsavedBytes = 0;
    } catch (error) {
      reportError("usageNotSaved", error);
    }
  }

  private startNewDayIfDue(): void {
    const today = dayOf(this.now());
    if (today === this.day) return;
    this.save();
    this.day = today;
    this.totalBytes = 0;
    this.unsavedBytes = 0;
    this.bytesByKey.clear();
  }
}
