import type { Socket } from "node:net";
import { clientMessageSchema, clientVersionSchema, PROTOCOL_VERSION, type ClientMessage, type ServerErrorCode, type ServerMessage } from "@drop/protocol/server";
import type { RawData, WebSocket } from "ws";
import type { Config } from "../config";
import { ConnectionLimiter } from "../limits/connectionLimiter";
import type { DailyBudget } from "../limits/dailyBudget";
import { ONE_MINUTE_MS, RateLimiter } from "../limits/rateLimiter";
import { SpeedLimit } from "../limits/speedLimit";
import { logEvent } from "../logger";
import { refuseClient, sendToClient, type Client } from "./client";
import { Heartbeat } from "./heartbeat";
import { RelaySession, type SessionEnd, type SessionLimits } from "./session";
import { WaitingRooms } from "./waitingRooms";

type ReadResult = { ok: true; message: ClientMessage } | { ok: false; code: ServerErrorCode };

/** How long clients get to hear why they were closed when the server stops. */
const GOODBYE_MS = 1000;
const CHECK_EVERY_MS = 50;

/** Waits for something to become true, for a limited time. */
async function waitUntil(isTrue: () => boolean, limitMs: number): Promise<void> {
  const deadline = performance.now() + limitMs;
  while (!isTrue() && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, CHECK_EVERY_MS));
  }
}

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
  private readonly connectionLimiter: ConnectionLimiter;
  private readonly claimLimiter: RateLimiter;
  private readonly joinLimiter: RateLimiter;
  private readonly totalJoinLimiter: RateLimiter;
  private readonly totalSpeedLimit: SpeedLimit;
  private readonly dailyBudget: DailyBudget;
  private isStopping = false;

  constructor(config: Config, dailyBudget: DailyBudget) {
    this.config = config;
    this.dailyBudget = dailyBudget;
    this.waitingRooms = new WaitingRooms(config.MAX_WAITING_CODES, config.CODE_LIFETIME_SECONDS * 1000, room => this.refuse(room.owner, "expired"));
    this.connectionLimiter = new ConnectionLimiter(config.MAX_CONNECTIONS, config.MAX_CONNECTIONS_PER_ADDRESS);
    this.claimLimiter = new RateLimiter(config.CLAIMS_PER_MINUTE_PER_ADDRESS, ONE_MINUTE_MS);
    this.joinLimiter = new RateLimiter(config.JOINS_PER_MINUTE_PER_ADDRESS, ONE_MINUTE_MS);
    this.totalJoinLimiter = new RateLimiter(config.JOINS_PER_MINUTE, ONE_MINUTE_MS);
    this.totalSpeedLimit = new SpeedLimit(config.MAX_BYTES_PER_SECOND);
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
  addConnection(socket: WebSocket, tcpSocket: Socket, limitKey: string): void {
    socket.on("error", () => socket.terminate());
    if (!this.connectionLimiter.add(limitKey)) {
      this.turnAway(socket);
      return;
    }

    const firstMessageTimer = setTimeout(() => this.refuse(client, "protocolError"), this.config.FIRST_MESSAGE_SECONDS * 1000);
    const client: Client = { socket, limitKey, heartbeat: new Heartbeat(socket, tcpSocket), phase: { name: "connected", firstMessageTimer } };
    this.clients.add(client);

    socket.on("message", (data, isBinary) => this.handleMessage(client, data, isBinary));
    socket.on("close", () => this.handleClose(client));
  }

  /** Takes no new transfers, and lets the running ones finish. Any that are left when the time is up are ended with a reason. */
  async drain(graceMs: number): Promise<void> {
    this.isStopping = true;
    for (const room of this.waitingRooms.all()) {
      this.refuse(room.owner, "serverStopping");
    }
    await waitUntil(() => this.sessions.size === 0, graceMs);

    if (this.sessions.size > 0) logEvent("transfersCutOff", { transfers: this.sessions.size });
    for (const session of [...this.sessions]) {
      this.endSession(session, { reason: "stopped", code: "serverStopping" });
    }
    await waitUntil(() => this.clients.size === 0, GOODBYE_MS);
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

  /** Tells a connection over the limit why it's refused. It gets one second to hear it, so refused connections can't pile up. */
  private turnAway(socket: WebSocket): void {
    logEvent("refused", { code: "rateLimited" });
    const message: ServerMessage = { type: "error", code: "rateLimited" };
    socket.send(JSON.stringify(message));
    socket.close();
    setTimeout(() => socket.terminate(), 1000).unref();
  }

  private handleClose(client: Client): void {
    this.clients.delete(client);
    this.connectionLimiter.remove(client.limitKey);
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

  /** Why no transfer can start now, or null when one can. */
  private get closedReason(): ServerErrorCode | null {
    if (this.isStopping) return "serverStopping";
    return this.config.RELAY_PAUSED ? "paused" : null;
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
    if (this.closedReason) {
      this.refuse(client, this.closedReason);
      return;
    }
    if (result.message.type === "claim") {
      this.claim(client);
    } else {
      this.join(client, result.message.roomNumber);
    }
  }

  private claim(client: Client): void {
    if (!this.claimLimiter.allow(client.limitKey)) {
      this.refuse(client, "rateLimited");
      return;
    }
    if (!this.dailyBudget.hasRoom(client.limitKey)) {
      this.refuse(client, "dailyLimitReached");
      return;
    }
    const room = this.waitingRooms.open(client);
    if (!room) {
      this.refuse(client, "busy");
      return;
    }
    this.leavePhase(client);
    client.phase = { name: "waiting", room };
    sendToClient(client, { type: "claimed", roomNumber: room.roomNumber, expiresInMs: this.config.CODE_LIFETIME_SECONDS * 1000 });
  }

  /** Every check comes before the room is touched, so the code still works for another try. */
  private join(client: Client, roomNumber: string): void {
    if (!this.joinLimiter.allow(client.limitKey)) {
      this.refuse(client, "rateLimited");
      return;
    }
    if (this.sessions.size >= this.config.MAX_TRANSFERS) {
      this.refuse(client, "busy");
      return;
    }
    const room = this.waitingRooms.find(roomNumber);
    if (!room) {
      this.refuse(client, "notFound");
      return;
    }
    // Counted only for a code that exists, or anyone could lock everyone out by trying empty numbers.
    if (!this.totalJoinLimiter.allow("everyone")) {
      this.refuse(client, "rateLimited");
      return;
    }

    this.leavePhase(room.owner);
    this.leavePhase(client);
    const session = new RelaySession(room.owner, client, this.createSessionLimits(), (limited, code) => this.endSession(limited, { reason: "stopped", code }));
    this.sessions.add(session);
    for (const side of [room.owner, client]) {
      side.phase = { name: "paired", session };
      sendToClient(side, { type: "paired" });
    }
    logEvent("transferStarted", { transfers: this.sessions.size });
  }

  private createSessionLimits(): SessionLimits {
    return {
      idleMs: this.config.TRANSFER_IDLE_SECONDS * 1000,
      maxMs: this.config.TRANSFER_MAX_SECONDS * 1000,
      maxBytes: this.config.MAX_BYTES_PER_TRANSFER,
      speedLimits: [new SpeedLimit(this.config.MAX_BYTES_PER_SECOND_PER_TRANSFER), this.totalSpeedLimit],
      dailyBudget: this.dailyBudget,
    };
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
    this.dailyBudget.save();
    logEvent("transferEnded", { transfers: this.sessions.size });
  }
}
