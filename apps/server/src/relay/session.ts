import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import { closeClient, type Client } from "./client";

/** Why a session ended. */
export type SessionEnd =
  /** This client's socket closed. */
  | { reason: "left"; client: Client }
  /** This client did something the server doesn't allow. */
  | { reason: "refused"; client: Client; code: ServerErrorCode };

/** Two paired clients. */
export class RelaySession {
  private readonly first: Client;
  private readonly second: Client;

  constructor(first: Client, second: Client) {
    this.first = first;
    this.second = second;
  }

  /** Closes both sides. Every end of a session comes through here, and this decides what each side is told. */
  end(end: SessionEnd): void {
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
