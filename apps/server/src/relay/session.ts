import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import type { DailyBudget } from "../limits/dailyBudget";
import type { SpeedLimit } from "../limits/speedLimit";
import { closeClient, type Client } from "./client";
import { Pipe } from "./pipe";

/** Why a session ended. */
export type SessionEnd =
  /** This client's socket closed. */
  | { reason: "left"; client: Client }
  /** This client did something the server doesn't allow. */
  | { reason: "refused"; client: Client; code: ServerErrorCode }
  /** The server stopped it, and both sides are told why. */
  | { reason: "stopped"; code: ServerErrorCode };

export interface SessionLimits {
  /** How long the session can go with nothing moving. */
  idleMs: number;
  /** How long it can last in all. */
  maxMs: number;
  /** How much can pass through it in all, both ways. */
  maxBytes: number;
  /** The speed limits it has to keep to, its own and any that it shares. */
  speedLimits: SpeedLimit[];
  /** What everyone can move in a day. */
  dailyBudget: DailyBudget;
}

/** Two paired clients, and a pipe each way between them. */
export class RelaySession {
  private readonly first: Client;
  private readonly second: Client;
  private readonly fromFirst: Pipe;
  private readonly fromSecond: Pipe;
  private readonly idleTimer: NodeJS.Timeout;
  private readonly maxTimer: NodeJS.Timeout;
  private readonly maxBytes: number;
  private readonly dailyBudget: DailyBudget;
  private readonly onLimit: (session: RelaySession, code: ServerErrorCode) => void;
  private forwardedBytes = 0;

  /** Calls `onLimit` when the session has reached a limit. The caller then ends it. */
  constructor(first: Client, second: Client, limits: SessionLimits, onLimit: (session: RelaySession, code: ServerErrorCode) => void) {
    this.first = first;
    this.second = second;
    this.fromFirst = new Pipe(first.socket, second.socket, limits.speedLimits);
    this.fromSecond = new Pipe(second.socket, first.socket, limits.speedLimits);
    this.idleTimer = setTimeout(() => onLimit(this, "transferIdle"), limits.idleMs);
    this.maxTimer = setTimeout(() => onLimit(this, "transferTooLong"), limits.maxMs);
    this.maxBytes = limits.maxBytes;
    this.dailyBudget = limits.dailyBudget;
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
    if (!this.dailyBudget.spend(from.limitKey, message.length)) {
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
    this.fromFirst.stop();
    this.fromSecond.stop();
    closeClient(this.first, this.messageFor(this.first, end));
    closeClient(this.second, this.messageFor(this.second, end));
  }

  private messageFor(client: Client, end: SessionEnd): ServerMessage {
    if (end.reason === "stopped" || (end.reason === "refused" && client === end.client)) {
      return { type: "error", code: end.code };
    }
    return { type: "peerLeft" };
  }
}
