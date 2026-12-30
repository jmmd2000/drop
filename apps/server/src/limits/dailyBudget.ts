import { reportError } from "../errorReporting";
import { dayOf } from "../stats/day";
import type { UsageStore } from "../store/usageStore";

export interface DailyLimits {
  bytesPerKey: number;
  totalBytes: number;
}

/**
 * Caps how many bytes the relay moves in a day, for each address and in all. A day ends at midnight UTC.
 * The total is saved, so a restart doesn't start it again. Addresses are never saved, so their counts do start again.
 */
export class DailyBudget {
  private readonly store: UsageStore;
  private readonly now: () => number;
  private readonly bytesByKey = new Map<string, number>();
  private day: string;
  private totalBytes: number;
  private unsavedBytes = 0;

  constructor(store: UsageStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
    this.day = dayOf(now());
    this.totalBytes = store.bytesOn(this.day);
  }

  /** What everyone has moved today. */
  get bytesUsedToday(): number {
    this.startNewDayIfDue();
    return this.totalBytes;
  }

  /** What everyone moved on each day from this one on. Days when nothing moved are left out. */
  bytesSince(day: string): { day: string; bytes: number }[] {
    this.save();
    return this.store.since(day);
  }

  /** Whether this key can still move something today. */
  hasRoom(key: string, limits: DailyLimits): boolean {
    this.startNewDayIfDue();
    return this.totalBytes < limits.totalBytes && (this.bytesByKey.get(key) ?? 0) < limits.bytesPerKey;
  }

  /** Takes bytes from today's budget. Returns false, and takes nothing, when there isn't enough left. */
  spend(key: string, bytes: number, limits: DailyLimits): boolean {
    this.startNewDayIfDue();
    const keyBytes = (this.bytesByKey.get(key) ?? 0) + bytes;
    if (keyBytes > limits.bytesPerKey || this.totalBytes + bytes > limits.totalBytes) return false;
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
