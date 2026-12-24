import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import { closeClient, type Client } from "./client";
import { Pipe } from "./pipe";

/** Why a session ended. */
export type SessionEnd =
  /** This client's socket closed. */
  | { reason: "left"; client: Client }
  /** This client did something the server doesn't allow. */
  | { reason: "refused"; client: Client; code: ServerErrorCode };

/** Two paired clients, and a pipe each way between them. */
export class RelaySession {
  private readonly first: Client;
  private readonly second: Client;
  private readonly fromFirst: Pipe;
  private readonly fromSecond: Pipe;

  constructor(first: Client, second: Client) {
    this.first = first;
    this.second = second;
    this.fromFirst = new Pipe(first.socket, second.socket);
    this.fromSecond = new Pipe(second.socket, first.socket);
  }

  /** How many bytes the server holds for both sides. */
  get waitingBytes(): number {
    return this.fromFirst.waitingBytes + this.fromSecond.waitingBytes;
  }

  /** Passes a binary message on to the other side. */
  forward(from: Client, message: Buffer): void {
    const pipe = from === this.first ? this.fromFirst : this.fromSecond;
    pipe.forward(message);
  }

  /**
   * Closes both sides, after anything still on its way to them. Every end of a session comes through here,
   * and this decides what each side is told.
   */
  end(end: SessionEnd): void {
    this.fromFirst.stop();
    this.fromSecond.stop();
    closeClient(this.first, this.messageFor(this.first, end));
    closeClient(this.second, this.messageFor(this.second, end));
  }

  private messageFor(client: Client, end: SessionEnd): ServerMessage {
    if (end.reason === "refused" && client === end.client) {
      return { type: "error", code: end.code };
    }
    return { type: "peerLeft" };
  }
}
