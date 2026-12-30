import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { InviteState, InviteSummary, NewInviteRequest } from "@drop/protocol/server";
import type { Invite, InviteStore } from "../store/inviteStore";
import { createToken, readToken } from "./tokens";

const ONE_DAY_MS = 86_400_000;
const GB = 1_000_000_000;
const KEEP_ENDED_FOR_MS = 30 * ONE_DAY_MS;

/** A plain fast hash is enough, because nobody can guess 32 random bytes. */
function hashSecret(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export function stateOf(invite: Invite): InviteState {
  if (invite.revokedAt !== null) return "revoked";
  if (invite.expiresAt <= Date.now()) return "expired";
  return invite.usedSends >= invite.maxSends ? "usedUp" : "active";
}

export type InviteProblem = "inviteUsedUp" | "inviteExpired" | "inviteRevoked";

/** Why an invite can't start a transfer, or null when it can. */
export function problemWith(invite: Invite): InviteProblem | null {
  switch (stateOf(invite)) {
    case "active":
      return null;
    case "usedUp":
      return "inviteUsedUp";
    case "expired":
      return "inviteExpired";
    case "revoked":
      return "inviteRevoked";
  }
}

/** The rules about invites, and the tokens that keep guests signed in. */
export class Invites {
  private readonly store: InviteStore;
  private readonly tokenKey: Buffer;

  constructor(store: InviteStore, tokenKey: Buffer) {
    this.store = store;
    this.tokenKey = tokenKey;
  }

  /** Makes an invite and gives the secret for its link. Only a hash is kept, so the link can't be shown again. */
  create(request: NewInviteRequest): string {
    const secret = randomBytes(32).toString("base64url");
    const createdAt = Date.now();
    this.store.add({
      id: randomUUID(),
      label: request.label,
      secretHash: hashSecret(secret),
      maxSends: request.maxSends,
      maxBytesPerSend: request.maxGBPerSend * GB,
      createdAt,
      expiresAt: createdAt + request.days * ONE_DAY_MS,
    });
    return secret;
  }

  findBySecret(secret: string): Invite | null {
    return this.store.findBySecretHash(hashSecret(secret));
  }

  list(): InviteSummary[] {
    return this.store.list().map(invite => ({
      id: invite.id,
      label: invite.label,
      maxSends: invite.maxSends,
      usedSends: invite.usedSends,
      maxBytesPerSend: invite.maxBytesPerSend,
      expiresAt: invite.expiresAt,
      state: stateOf(invite),
    }));
  }

  /** Makes a token that lasts as long as the invite. */
  createToken(invite: Invite): string {
    return createToken(this.tokenKey, { kind: "guest", inviteID: invite.id, expiresAt: invite.expiresAt });
  }

  /** Finds the invite that a guest's token is for, as it is now. It may have been used up or revoked since. */
  findByToken(token: string): Invite | null {
    const payload = readToken(this.tokenKey, token, Date.now());
    return payload?.kind === "guest" ? this.store.find(payload.inviteID) : null;
  }

  /** Counts one send, and returns why it can't be used, or null when it was. The invite is looked up again, because it may have changed. */
  useSend(id: string): InviteProblem | null {
    if (this.store.useSend(id, Date.now())) return null;
    const invite = this.store.find(id);
    return (invite && problemWith(invite)) ?? "inviteRevoked";
  }

  /** Ends an invite for good. Returns false if there is no such invite, or it was revoked already. */
  revoke(id: string): boolean {
    return this.store.revoke(id, Date.now());
  }

  /** Removes invites 30 days after they end, so the owner has time to see what became of them. */
  removeOld(): void {
    this.store.removeEndedBefore(Date.now() - KEEP_ENDED_FOR_MS);
  }
}
