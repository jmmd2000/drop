import type { DatabaseSync } from "node:sqlite";
import { runInTransaction } from "./database";

/** One thing that is counted each day. */
export type TotalName =
  | "finished"
  | "cancelled"
  | "declined"
  | "connectionLost"
  | "failed"
  /** Codes to send files that nobody used. */
  | "nobodyJoined"
  | "wrongCode"
  | "tooManyTries"
  | "overLimit"
  /** For how many milliseconds data moved, over every transfer. */
  | "movingMs"
  /** How much moved in that time. */
  | "movedBytes";

/** A day is written like 2026-11-09. */
export interface DayTotal {
  day: string;
  name: TotalName;
  amount: number;
}

/** Remembers totals for each day. It has nothing about any one transfer. */
export class TotalsStore {
  private readonly database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.database = database;
  }

  add(totals: DayTotal[]): void {
    const statement = this.database.prepare("INSERT INTO daily_totals (day, name, amount) VALUES (?, ?, ?) ON CONFLICT (day, name) DO UPDATE SET amount = amount + excluded.amount");
    runInTransaction(this.database, () => {
      for (const { day, name, amount } of totals) statement.run(day, name, amount);
    });
  }

  since(day: string): DayTotal[] {
    const rows = this.database.prepare("SELECT day, name, amount FROM daily_totals WHERE day >= ? ORDER BY day, name").all(day);
    return rows.map(row => ({ day: String(row.day), name: String(row.name) as TotalName, amount: Number(row.amount) }));
  }
}
