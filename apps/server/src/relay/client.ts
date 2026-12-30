import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import type { WebSocket } from "ws";
import type { Heartbeat } from "./heartbeat";
import type { RelaySession } from "./session";
import type { WaitingRoom } from "./waitingRooms";

/** Where a client is. Each phase holds only what that phase needs. */
export type ClientPhase =
  | { name: "connected"; firstMessageTimer: NodeJS.Timeout }
  | { name: "waiting"; room: WaitingRoom }
  | { name: "paired"; session: RelaySession }
  /** The transfer is over, and the server waits a moment to hear how it ended. */
  | { name: "reporting"; session: RelaySession; timer: NodeJS.Timeout }
  | { name: "closed" };

export interface Client {
  socket: WebSocket;
  /** What limits count this client by. */
  limitKey: string;
  /**
   * The cookies from when the socket opened, or the token from a claim. They are checked when the client asks for
   * a code, because they can have ended by then.
   */
  signInTokens: string[];
  heartbeat: Heartbeat;
  phase: ClientPhase;
}

export function sendToClient(client: Client, message: ServerMessage): void {
  if (client.socket.readyState === client.socket.OPEN) {
    client.socket.send(JSON.stringify(message));
  }
}

/** Closes the socket once everything queued has gone out, with a last message if there is one. */
export function closeClient(client: Client, message?: ServerMessage): void {
  client.phase = { name: "closed" };
  if (message) sendToClient(client, message);
  client.socket.close();
}

export function refuseClient(client: Client, code: ServerErrorCode): void {
  closeClient(client, { type: "error", code });
}
