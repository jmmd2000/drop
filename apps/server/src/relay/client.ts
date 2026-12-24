import type { ServerErrorCode, ServerMessage } from "@drop/protocol/server";
import type { WebSocket } from "ws";
import type { Heartbeat } from "./heartbeat";
import type { RelaySession } from "./session";
import type { WaitingRoom } from "./waitingRooms";

/** Where a client is. Each phase holds only what that phase needs. */
export type ClientPhase = { name: "connected"; firstMessageTimer: NodeJS.Timeout } | { name: "waiting"; room: WaitingRoom } | { name: "paired"; session: RelaySession } | { name: "closed" };

export interface Client {
  socket: WebSocket;
  /** What limits count this client by. */
  limitKey: string;
  /**
   * The cookie from when the socket opened, or the token from a claim. It's checked when the client asks for a code,
   * because it can have ended by then.
   */
  signInToken: string | undefined;
  heartbeat: Heartbeat;
  phase: ClientPhase;
}

export function sendToClient(client: Client, message: ServerMessage): void {
  if (client.socket.readyState === client.socket.OPEN) {
    client.socket.send(JSON.stringify(message));
  }
}

/** Sends a last message, then closes the socket once everything queued has gone out. */
export function closeClient(client: Client, message: ServerMessage): void {
  client.phase = { name: "closed" };
  sendToClient(client, message);
  client.socket.close();
}

export function refuseClient(client: Client, code: ServerErrorCode): void {
  closeClient(client, { type: "error", code });
}
