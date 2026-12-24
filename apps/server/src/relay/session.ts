import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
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

export interface SessionTimes {
  /** How long the session can go with nothing moving. */
  idleMs: number;
  /** How long it can last in all. */
  maxMs: number;
}

/** Two paired clients, and a pipe each way between them. */
export class RelaySession {
  private readonly first: Client;
  private readonly second: Client;
  private readonly fromFirst: Pipe;
  private readonly fromSecond: Pipe;
  private readonly idleTimer: NodeJS.Timeout;
  private readonly maxTimer: NodeJS.Timeout;

  /** Calls `onTimeUp` when the session has run out of time. The caller then ends it. */
  constructor(first: Client, second: Client, times: SessionTimes, onTimeUp: (session: RelaySession, code: ServerErrorCode) => void) {
    this.first = first;
    this.second = second;
    this.fromFirst = new Pipe(first.socket, second.socket);
    this.fromSecond = new Pipe(second.socket, first.socket);
    this.idleTimer = setTimeout(() => onTimeUp(this, "transferIdle"), times.idleMs);
    this.maxTimer = setTimeout(() => onTimeUp(this, "transferTooLong"), times.maxMs);
  }

  /** How many bytes the server holds for both sides. */
  get waitingBytes(): number {
    return this.fromFirst.waitingBytes + this.fromSecond.waitingBytes;
  }

  /** Passes a binary message on to the other side. */
  forward(from: Client, message: Buffer): void {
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
