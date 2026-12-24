import type { Socket } from "node:net";
import { clientMessageSchema, clientVersionSchema, PROTOCOL_VERSION, type ClientMessage, type ServerErrorCode } from "@drop/protocol/server";
import type { RawData, WebSocket } from "ws";
import type { Config } from "../config";
import { logEvent } from "../logger";
import { refuseClient, sendToClient, type Client } from "./client";
import { Heartbeat } from "./heartbeat";
import { RelaySession, type SessionEnd } from "./session";
import { WaitingRooms } from "./waitingRooms";

type ReadResult = { ok: true; message: ClientMessage } | { ok: false; code: ServerErrorCode };

function readClientMessage(data: RawData): ReadResult {
  let value: unknown;
  try {
    value = JSON.parse(data.toString());
  } catch {
    return { ok: false, code: "protocolError" };
  }
  const versionResult = clientVersionSchema.safeParse(value);
  if (versionResult.success && versionResult.data.version !== PROTOCOL_VERSION) return { ok: false, code: "upgradeRequired" };

  const result = clientMessageSchema.safeParse(value);
  return result.success ? { ok: true, message: result.data } : { ok: false, code: "protocolError" };
}

/** Pairs clients by room number, and keeps track of every client and session. */
export class RelayHub {
  private readonly config: Config;
  private readonly clients = new Set<Client>();
  private readonly sessions = new Set<RelaySession>();
  private readonly waitingRooms: WaitingRooms;
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(config: Config) {
    this.config = config;
    this.waitingRooms = new WaitingRooms(config.MAX_WAITING_CODES, config.CODE_LIFETIME_SECONDS * 1000, room => this.refuse(room.owner, "expired"));
    this.heartbeatTimer = setInterval(() => this.dropSilentClients(), config.HEARTBEAT_SECONDS * 1000);
  }

  /** How many bytes the server holds because clients haven't taken them yet. */
  get waitingBytes(): number {
    let total = 0;
    for (const session of this.sessions) {
      total += session.waitingBytes;
    }
    return total;
  }

  get counts(): { connections: number; waiting: number; transfers: number } {
    return { connections: this.clients.size, waiting: this.waitingRooms.count, transfers: this.sessions.size };
  }

  /** Takes a new client. The TCP socket is the one under the WebSocket. */
  addConnection(socket: WebSocket, tcpSocket: Socket): void {
    const firstMessageTimer = setTimeout(() => this.refuse(client, "protocolError"), this.config.FIRST_MESSAGE_SECONDS * 1000);
    const client: Client = { socket, heartbeat: new Heartbeat(socket, tcpSocket), phase: { name: "connected", firstMessageTimer } };
    this.clients.add(client);

    socket.on("message", (data, isBinary) => this.handleMessage(client, data, isBinary));
    socket.on("close", () => this.handleClose(client));
    socket.on("error", () => socket.terminate());
  }

  /** Cuts off every client. */
  stop(): void {
    clearInterval(this.heartbeatTimer);
    for (const client of this.clients) {
      client.socket.terminate();
    }
  }

  private dropSilentClients(): void {
    for (const client of this.clients) {
      if (!client.heartbeat.beat()) client.socket.terminate();
    }
  }

  private handleClose(client: Client): void {
    this.clients.delete(client);
    if (client.phase.name === "paired") {
      this.endSession(client.phase.session, { reason: "left", client });
    } else {
      this.leavePhase(client);
    }
  }

  private handleMessage(client: Client, data: RawData, isBinary: boolean): void {
    switch (client.phase.name) {
      case "connected":
        this.handleFirstMessage(client, data, isBinary);
        return;
      case "waiting":
        this.refuse(client, "protocolError");
        return;
      case "paired":
        if (isBinary) {
          // ws gives every message as one Buffer, unless its binaryType is changed.
          client.phase.session.forward(client, data as Buffer);
        } else {
          this.refuse(client, "protocolError");
        }
        return;
      case "closed":
        return;
    }
  }

  private handleFirstMessage(client: Client, data: RawData, isBinary: boolean): void {
    if (isBinary) {
      this.refuse(client, "protocolError");
      return;
    }
    const result = readClientMessage(data);
    if (!result.ok) {
      this.refuse(client, result.code);
      return;
    }
    if (result.message.type === "claim") {
      this.claim(client);
    } else {
      this.join(client, result.message.roomNumber);
    }
  }

  private claim(client: Client): void {
    const room = this.waitingRooms.open(client);
    if (!room) {
      this.refuse(client, "busy");
      return;
    }
    this.leavePhase(client);
    client.phase = { name: "waiting", room };
    sendToClient(client, { type: "claimed", roomNumber: room.roomNumber, expiresInMs: this.config.CODE_LIFETIME_SECONDS * 1000 });
  }

  private join(client: Client, roomNumber: string): void {
    // Checked before the room is touched, so the code still works for another try.
    if (this.sessions.size >= this.config.MAX_TRANSFERS) {
      this.refuse(client, "busy");
      return;
    }
    const room = this.waitingRooms.find(roomNumber);
    if (!room) {
      this.refuse(client, "notFound");
      return;
    }

    this.leavePhase(room.owner);
    this.leavePhase(client);
    const times = { idleMs: this.config.TRANSFER_IDLE_SECONDS * 1000, maxMs: this.config.TRANSFER_MAX_SECONDS * 1000 };
    const session = new RelaySession(room.owner, client, times, (timedOut, code) => this.endSession(timedOut, { reason: "stopped", code }));
    this.sessions.add(session);
    for (const side of [room.owner, client]) {
      side.phase = { name: "paired", session };
      sendToClient(side, { type: "paired" });
    }
    logEvent("transferStarted", { transfers: this.sessions.size });
  }

  private refuse(client: Client, code: ServerErrorCode): void {
    logEvent("refused", { code });
    if (client.phase.name === "paired") {
      this.endSession(client.phase.session, { reason: "refused", client, code });
    } else {
      this.leavePhase(client);
      refuseClient(client, code);
    }
  }

  /** Lets go of the timer or the room that a client holds before it's paired. */
  private leavePhase(client: Client): void {
    if (client.phase.name === "connected") {
      clearTimeout(client.phase.firstMessageTimer);
    } else if (client.phase.name === "waiting") {
      this.waitingRooms.close(client.phase.room);
    }
    client.phase = { name: "closed" };
  }

  private endSession(session: RelaySession, end: SessionEnd): void {
    this.sessions.delete(session);
    session.end(end);
    logEvent("transferEnded", { transfers: this.sessions.size });
  }
}
