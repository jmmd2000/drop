import type { Invite } from "../store/inviteStore";
import type { Invites } from "./invites";
import type { OwnerAccess } from "./ownerAccess";

/** Who a client is. A guest's invite is as it is now, so it may have ended. */
export type Identity = { kind: "owner" } | { kind: "guest"; invite: Invite };

/** Works out who a client is from the sign-in tokens it has. */
export class AccessControl {
  readonly owner: OwnerAccess;
  readonly invites: Invites;

  constructor(owner: OwnerAccess, invites: Invites) {
    this.owner = owner;
    this.invites = invites;
  }

  /** A browser can be signed in as both. The owner comes first, because the owner can do more. */
  identify(tokens: string[]): Identity | null {
    if (tokens.some(token => this.owner.isOwnerToken(token))) return { kind: "owner" };
    for (const token of tokens) {
      const invite = this.invites.findByToken(token);
      if (invite) return { kind: "guest", invite };
    }
    return null;
  }
}
