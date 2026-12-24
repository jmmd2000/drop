/**
 * Each change to the database, in order. A migration that has been released never changes.
 *
 * A new one only adds things. The version before it must still start with the new database, so an upgrade can
 * be undone. Something that is no longer used can be dropped one release later.
 */
export const MIGRATIONS: string[] = [
  `CREATE TABLE daily_usage (
    day TEXT PRIMARY KEY,
    bytes INTEGER NOT NULL
  ) STRICT`,
  `CREATE TABLE settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT`,
];
