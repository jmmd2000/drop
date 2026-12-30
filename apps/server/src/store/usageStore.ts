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

  since(day: string): { day: string; bytes: number }[] {
    const rows = this.database.prepare("SELECT day, bytes FROM daily_usage WHERE day >= ?").all(day);
    return rows.map(row => ({ day: String(row.day), bytes: Number(row.bytes) }));
  }

  addBytes(day: string, bytes: number): void {
    this.database.prepare("INSERT INTO daily_usage (day, bytes) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes").run(day, bytes);
  }
}
