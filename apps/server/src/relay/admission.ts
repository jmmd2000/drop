import type { ServerErrorCode, TransferRole } from "@drop/protocol/server";
import type { AccessControl, Identity } from "../access/accessControl";
import { problemWith } from "../access/invites";
import type { Config } from "../config";
import type { DailyBudget } from "../limits/dailyBudget";
import { dailyLimitsOf, type TransferSettings } from "../limits/transferSettings";
import { ONE_MINUTE_MS, RateLimiter } from "../limits/rateLimiter";
import type { Invite } from "../store/inviteStore";
import type { Client } from "./client";
import type { RelaySession } from "./session";
import type { WaitingRoom, WaitingRooms } from "./waitingRooms";

export type ClaimResult = { ok: true; identity: Identity } | { ok: false; code: ServerErrorCode };
export type JoinResult = { ok: true; room: WaitingRoom } | { ok: false; code: ServerErrorCode };

function isInviteRunning(inviteID: string, sessions: ReadonlySet<RelaySession>): boolean {
  return [...sessions].some(session => session.inviteID === inviteID);
}

/** The rules for who may start a transfer, and who may join one. It decides, and the hub acts on it. */
export class Admission {
  private readonly config: Config;
  private readonly waitingRooms: WaitingRooms;
  private readonly access: AccessControl;
  private readonly dailyBudget: DailyBudget;
  private readonly settings: TransferSettings;
  private readonly claimLimiter: RateLimiter;
  private readonly joinLimiter: RateLimiter;
  private readonly totalJoinLimiter: RateLimiter;
  private isStopping = false;

  constructor(config: Config, waitingRooms: WaitingRooms, dailyBudget: DailyBudget, access: AccessControl, settings: TransferSettings) {
    this.config = config;
    this.access = access;
    this.waitingRooms = waitingRooms;
    this.dailyBudget = dailyBudget;
    this.settings = settings;
    this.claimLimiter = new RateLimiter(config.CLAIMS_PER_MINUTE_PER_ADDRESS, ONE_MINUTE_MS);
    this.joinLimiter = new RateLimiter(config.JOINS_PER_MINUTE_PER_ADDRESS, ONE_MINUTE_MS);
    this.totalJoinLimiter = new RateLimiter(config.JOINS_PER_MINUTE, ONE_MINUTE_MS);
  }

  /** Lets nobody in from now on. */
  stop(): void {
    this.isStopping = true;
  }

  /** Finds out who wants a code, and whether they can have one. */
  checkClaim(client: Client, role: TransferRole): ClaimResult {
    if (this.closedReason) return { ok: false, code: this.closedReason };
    if (!this.claimLimiter.allow(client.limitKey)) return { ok: false, code: "rateLimited" };
    const identity = this.access.identify(client.signInTokens);
    if (!identity) return { ok: false, code: "signInRequired" };
    // An invite counts what its guest sends, and that says nothing about what others send to the guest.
    if (role === "receiver" && identity.kind !== "owner") return { ok: false, code: "ownerOnly" };
    const problem = identity.kind === "guest" ? this.checkGuest(identity.invite) : null;
    if (problem) return { ok: false, code: problem };
    if (!this.dailyBudget.hasRoom(client.limitKey, dailyLimitsOf(this.settings.limits))) return { ok: false, code: "dailyLimitReached" };
    return { ok: true, identity };
  }

  /** Finds the room for a join. The room isn't touched, so after a refusal its code still works for another try. */
  checkJoin(client: Client, roomNumber: string, role: TransferRole, sessions: ReadonlySet<RelaySession>): JoinResult {
    if (this.closedReason) return { ok: false, code: this.closedReason };
    if (!this.joinLimiter.allow(client.limitKey)) return { ok: false, code: "rateLimited" };
    if (sessions.size >= this.config.MAX_TRANSFERS) return { ok: false, code: "busy" };
    const room = this.waitingRooms.find(roomNumber);
    if (!room) return { ok: false, code: "notFound" };
    if (room.role === role) return { ok: false, code: "sameRole" };
    // A guest has one transfer at a time, so that one invite can't take every slot.
    if (room.identity.kind === "guest" && isInviteRunning(room.identity.invite.id, sessions)) return { ok: false, code: "busy" };
    // Counted only for a code that exists, or anyone could lock everyone out by trying empty numbers.
    if (!this.totalJoinLimiter.allow("everyone")) return { ok: false, code: "rateLimited" };
    return { ok: true, room };
  }

  /** A code that nobody joins costs the guest nothing. With one code at a time, two of them can't both go for the last send. */
  private checkGuest(invite: Invite): ServerErrorCode | null {
    const hasWaitingCode = this.waitingRooms.all().some(({ identity }) => identity.kind === "guest" && identity.invite.id === invite.id);
    return problemWith(invite) ?? (hasWaitingCode ? "inviteInUse" : null);
  }

  private get closedReason(): ServerErrorCode | null {
    if (this.isStopping) return "serverStopping";
    return this.settings.isPaused ? "paused" : null;
  }
}
