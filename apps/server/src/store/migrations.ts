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
  `CREATE TABLE invites (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    secret_hash BLOB NOT NULL UNIQUE,
    max_sends INTEGER NOT NULL,
    used_sends INTEGER NOT NULL DEFAULT 0,
    max_bytes_per_send INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  ) STRICT`,
  `CREATE TABLE daily_totals (
    day TEXT NOT NULL,
    name TEXT NOT NULL,
    amount INTEGER NOT NULL,
    PRIMARY KEY (day, name)
  ) STRICT`,
];
