import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "./migrations";

/** Runs work that must happen completely or not at all. */
export function runInTransaction<Result>(database: DatabaseSync, work: () => Result): Result {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

/** Runs the migrations that this database hasn't had. SQLite's user_version counts the ones it has. */
export function migrate(database: DatabaseSync, migrations = MIGRATIONS): void {
  const { user_version: doneCount } = database.prepare("PRAGMA user_version").get() as { user_version: number };
  for (const [index, migration] of migrations.entries()) {
    if (index < doneCount) continue;
    runInTransaction(database, () => {
      database.exec(migration);
      database.exec(`PRAGMA user_version = ${index + 1}`);
    });
  }
}

/** Opens the database file, and brings it up to date. It makes the file and its folder if they aren't there. */
export function openDatabase(filePath: string): DatabaseSync {
  if (filePath !== ":memory:") mkdirSync(path.dirname(filePath), { recursive: true });
  const database = new DatabaseSync(filePath);
  // Lets a backup read the file while the server writes to it.
  database.exec("PRAGMA journal_mode = WAL");
  // The container's own disk is read-only, so SQLite can't put temporary files there.
  database.exec("PRAGMA temp_store = MEMORY");
  migrate(database);
  return database;
}
