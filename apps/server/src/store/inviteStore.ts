import type { DatabaseSync, SQLOutputValue } from "node:sqlite";

/** Lets a guest send without the owner's password. Times are in milliseconds since 1970. */
export interface Invite {
  id: string;
  label: string;
  maxSends: number;
  usedSends: number;
  maxBytesPerSend: number;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
}

export type NewInvite = Omit<Invite, "usedSends" | "revokedAt"> & { secretHash: Buffer };

const COLUMNS = "id, label, max_sends, used_sends, max_bytes_per_send, created_at, expires_at, revoked_at";

function toInvite(row: Record<string, SQLOutputValue>): Invite {
  return {
    id: String(row.id),
    label: String(row.label),
    maxSends: Number(row.max_sends),
    usedSends: Number(row.used_sends),
    maxBytesPerSend: Number(row.max_bytes_per_send),
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
  };
}

/** Reads and writes invites. The rules about them are in the access folder. */
export class InviteStore {
  private readonly database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.database = database;
  }

  add(invite: NewInvite): void {
    this.database
      .prepare("INSERT INTO invites (id, label, secret_hash, max_sends, max_bytes_per_send, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(invite.id, invite.label, invite.secretHash, invite.maxSends, invite.maxBytesPerSend, invite.createdAt, invite.expiresAt);
  }

  find(id: string): Invite | null {
    const row = this.database.prepare(`SELECT ${COLUMNS} FROM invites WHERE id = ?`).get(id);
    return row ? toInvite(row) : null;
  }

  findBySecretHash(secretHash: Buffer): Invite | null {
    const row = this.database.prepare(`SELECT ${COLUMNS} FROM invites WHERE secret_hash = ?`).get(secretHash);
    return row ? toInvite(row) : null;
  }

  /** Every invite, newest first. */
  list(): Invite[] {
    return this.database.prepare(`SELECT ${COLUMNS} FROM invites ORDER BY created_at DESC`).all().map(toInvite);
  }

  /** Counts one send. It's one statement, so two sends at once can't both take the last one. Returns false if the invite can't be used. */
  useSend(id: string, now: number): boolean {
    const result = this.database.prepare("UPDATE invites SET used_sends = used_sends + 1 WHERE id = ? AND used_sends < max_sends AND revoked_at IS NULL AND expires_at > ?").run(id, now);
    return result.changes === 1;
  }

  /** Returns false if there is no such invite, or it was revoked already. */
  revoke(id: string, now: number): boolean {
    return this.database.prepare("UPDATE invites SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now, id).changes === 1;
  }

  /** Removes the invites that ran out or were revoked before a time. */
  removeEndedBefore(time: number): void {
    this.database.prepare("DELETE FROM invites WHERE expires_at < ? OR revoked_at < ?").run(time, time);
  }
}
