import type { DatabaseSync } from "node:sqlite";

/** Remembers how many bytes the relay has moved each day. A day is written like 2026-11-09. */
export class UsageStore {
  private readonly database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.database = database;
  }

  bytesOn(day: string): number {
    const row = this.database.prepare("SELECT bytes FROM daily_usage WHERE day = ?").get(day);
    return Number(row?.bytes ?? 0);
  }

  addBytes(day: string, bytes: number): void {
    this.database.prepare("INSERT INTO daily_usage (day, bytes) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes").run(day, bytes);
  }
}
