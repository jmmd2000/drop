import type { DatabaseSync } from "node:sqlite";

/** Small values that belong to this install, by name. */
export class SettingsStore {
  private readonly database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.database = database;
  }

  read(name: string): string | null {
    const row = this.database.prepare("SELECT value FROM settings WHERE name = ?").get(name);
    return row ? String(row.value) : null;
  }

  write(name: string, value: string): void {
    this.database.prepare("INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").run(name, value);
  }
}
