import { DEFAULT_LIMITS, transferLimitsSchema, type TransferLimits } from "@drop/protocol/server";
import { z } from "zod";
import { reportError } from "../errorReporting";
import type { SettingsStore } from "../store/settingsStore";
import type { DailyLimits } from "./dailyBudget";

const GB = 1_000_000_000;
const SETTING_NAME = "transfers";
const storedSchema = z.object({ isPaused: z.boolean(), limits: transferLimitsSchema });

export function dailyLimitsOf({ maxGBPerDayPerAddress, maxGBPerDay }: TransferLimits): DailyLimits {
  return { bytesPerKey: maxGBPerDayPerAddress * GB, totalBytes: maxGBPerDay * GB };
}

/** What the owner can change about transfers while the server runs. It's saved, so it survives a restart. */
export class TransferSettings {
  private readonly store: SettingsStore;
  private pausedNow = false;
  private currentLimits = DEFAULT_LIMITS;

  constructor(store: SettingsStore) {
    this.store = store;
    const saved = store.read(SETTING_NAME);
    if (saved === null) return;
    try {
      const { isPaused, limits } = storedSchema.parse(JSON.parse(saved));
      this.pausedNow = isPaused;
      this.currentLimits = limits;
    } catch (error) {
      // The owner has to be able to get in and set them again.
      reportError("settingsNotRead", error);
    }
  }

  get isPaused(): boolean {
    return this.pausedNow;
  }

  get limits(): TransferLimits {
    return this.currentLimits;
  }

  setPaused(isPaused: boolean): void {
    this.save(isPaused, this.currentLimits);
  }

  setLimits(limits: TransferLimits): void {
    this.save(this.pausedNow, limits);
  }

  /** Nothing changes when the save fails. */
  private save(isPaused: boolean, limits: TransferLimits): void {
    this.store.write(SETTING_NAME, JSON.stringify({ isPaused, limits }));
    this.pausedNow = isPaused;
    this.currentLimits = limits;
  }
}
