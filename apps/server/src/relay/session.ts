import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import type { InviteProblem } from "../access/invites";
import type { DailyBudget, DailyLimits } from "../limits/dailyBudget";
import type { SpeedLimit } from "../limits/speedLimit";
import type { Invite } from "../store/inviteStore";
import { closeClient, type Client } from "./client";
import { Pipe } from "./pipe";

/** Why a session ended. */
export type SessionEnd =
  /** This client's socket closed. */
  | { reason: "left"; client: Client }
  /** This client did something the server doesn't allow. */
  | { reason: "refused"; client: Client; code: ServerErrorCode }
  /** The server stopped it, and both sides are told why. */
  | { reason: "stopped"; code: ServerErrorCode }
  /** The first client's invite has ended. The second only hears that its peer left, because the invite is no business of theirs. */
  | { reason: "inviteEnded"; code: InviteProblem };

export interface SessionLimits {
  /** How long the session can go with nothing moving. */
  idleMs: number;
  /** How long it can last in all. */
  maxMs: number;
  /** How much can pass through it in all, both ways. */
  maxBytes: number;
  /** The speed limits it has to keep to, its own and any that it shares. */
  speedLimits: SpeedLimit[];
  /** What everyone has moved today, and how much they can. */
  dailyBudget: DailyBudget;
  dailyLimits: DailyLimits;
  /** The invite that the first client uses, if it's a guest. */
  invite: Invite | null;
}

/** Two paired clients, and a pipe each way between them. */
export class RelaySession {
  private readonly first: Client;
  private readonly second: Client;
  private readonly fromFirst: Pipe;
  private readonly fromSecond: Pipe;
  private readonly idleTimer: NodeJS.Timeout;
  private readonly maxTimer: NodeJS.Timeout;
  private readonly inviteTimer: NodeJS.Timeout | undefined;
  /** The invite that the first client uses, if it's a guest. */
  readonly inviteID: string | null;
  private readonly maxBytes: number;
  private readonly dailyBudget: DailyBudget;
  private readonly dailyLimits: DailyLimits;
  private readonly onLimit: (session: RelaySession, code: ServerErrorCode) => void;
  private forwardedBytes = 0;

  /** The first client is the one that asked for the code. Calls `onLimit` when the session has reached a limit, and the caller then ends it. */
  constructor(first: Client, second: Client, limits: SessionLimits, onLimit: (session: RelaySession, code: ServerErrorCode) => void) {
    this.first = first;
    this.second = second;
    this.fromFirst = new Pipe(first.socket, second.socket, limits.speedLimits);
    this.fromSecond = new Pipe(second.socket, first.socket, limits.speedLimits);
    this.idleTimer = setTimeout(() => onLimit(this, "transferIdle"), limits.idleMs);
    this.maxTimer = setTimeout(() => onLimit(this, "transferTooLong"), limits.maxMs);
    this.inviteID = limits.invite?.id ?? null;
    const inviteEndsInMs = limits.invite ? limits.invite.expiresAt - Date.now() : Infinity;
    // A later end needs no timer, because the session can't last that long. Node's timers can't count that far either.
    if (inviteEndsInMs < limits.maxMs) this.inviteTimer = setTimeout(() => onLimit(this, "inviteExpired"), inviteEndsInMs);
    this.maxBytes = limits.maxBytes;
    this.dailyBudget = limits.dailyBudget;
    this.dailyLimits = limits.dailyLimits;
    this.onLimit = onLimit;
  }

  /** How many bytes the server holds for both sides. */
  get waitingBytes(): number {
    return this.fromFirst.waitingBytes + this.fromSecond.waitingBytes;
  }

  /** Passes a binary message on to the other side, unless that would go over a byte limit. */
  forward(from: Client, message: Buffer): void {
    if (this.forwardedBytes + message.length > this.maxBytes) {
      this.onLimit(this, "transferTooBig");
      return;
    }
    if (!this.dailyBudget.spend(from.limitKey, message.length, this.dailyLimits)) {
      this.onLimit(this, "dailyLimitReached");
      return;
    }
    this.forwardedBytes += message.length;
    const pipe = from === this.first ? this.fromFirst : this.fromSecond;
    pipe.forward(message);
    this.idleTimer.refresh();
  }

  /**
   * Closes both sides, after anything still on its way to them. Every end of a session comes through here,
   * and this decides what each side is told.
   */
  end(end: SessionEnd): void {
    clearTimeout(this.idleTimer);
    clearTimeout(this.maxTimer);
    clearTimeout(this.inviteTimer);
    this.fromFirst.stop();
    this.fromSecond.stop();
    closeClient(this.first, this.messageFor(this.first, end));
    closeClient(this.second, this.messageFor(this.second, end));
  }

  private messageFor(client: Client, end: SessionEnd): ServerMessage {
    if (end.reason === "inviteEnded" && client === this.first) {
      return { type: "error", code: end.code };
    }
    if (end.reason === "stopped" || (end.reason === "refused" && client === end.client)) {
      return { type: "error", code: end.code };
    }
    return { type: "peerLeft" };
  }
}
