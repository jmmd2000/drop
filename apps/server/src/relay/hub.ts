import type { Socket } from "node:net";
import { clientMessageSchema, clientVersionSchema, PROTOCOL_VERSION, reportSchema, type ClientMessage, type ServerErrorCode, type ServerMessage } from "@drop/protocol/server";
import type { RawData, WebSocket } from "ws";
import type { AccessControl } from "../access/accessControl";
import type { Config } from "../config";
import { reportError } from "../errorReporting";
import { ConnectionLimiter } from "../limits/connectionLimiter";
import type { DailyBudget } from "../limits/dailyBudget";
import { ONE_MINUTE_MS } from "../limits/rateLimiter";
import { SpeedLimit } from "../limits/speedLimit";
import { dailyLimitsOf, type TransferSettings } from "../limits/transferSettings";
import { logEvent } from "../logger";
import type { DailyTotals } from "../stats/dailyTotals";
import type { Invite } from "../store/inviteStore";
import { Admission } from "./admission";
import { closeClient, refuseClient, sendToClient, type Client } from "./client";
import { Heartbeat } from "./heartbeat";
import { RelaySession, type SessionEnd, type SessionLimits } from "./session";
import { WaitingRooms } from "./waitingRooms";

/** What goes around the files adds less than 1%, and someone who may send 5 GB must be able to send a file of exactly 5 GB. */
const ENCRYPTED_SIZE_FACTOR = 1.01;
const MB = 1_000_000;
const GB = 1_000_000_000;

type MessageOf<Type extends ClientMessage["type"]> = Extract<ClientMessage, { type: Type }>;
type ReadResult = { ok: true; message: ClientMessage } | { ok: false; code: ServerErrorCode };

/** How long clients get to hear why they were closed when the server stops. */
const GOODBYE_MS = 1000;
const CHECK_EVERY_MS = 50;
/** How long the client that made a code gets to say how its transfer ended, once the other side has gone. */
const REPORT_WITHIN_MS = 1000;

/** Waits for something to become true, for a limited time. */
async function waitUntil(isTrue: () => boolean, limitMs: number): Promise<void> {
  const deadline = performance.now() + limitMs;
  while (!isTrue() && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, CHECK_EVERY_MS));
  }
}

/** Parses JSON that can hold anything. Null when it isn't JSON. */
function parseJSON(data: RawData): unknown {
  try {
    return JSON.parse(data.toString());
  } catch {
    return null;
  }
}

function readClientMessage(data: RawData): ReadResult {
  const value = parseJSON(data);
  const versionResult = clientVersionSchema.safeParse(value);
  if (versionResult.success && versionResult.data.version !== PROTOCOL_VERSION) return { ok: false, code: "upgradeRequired" };

  const result = clientMessageSchema.safeParse(value);
  return result.success ? { ok: true, message: result.data } : { ok: false, code: "protocolError" };
}

interface RelayServices {
  config: Config;
  dailyBudget: DailyBudget;
  dailyTotals: DailyTotals;
  access: AccessControl;
  settings: TransferSettings;
}

/** What the request that opened a socket says about the client. */
export type ConnectionDetails = Pick<Client, "limitKey" | "signInTokens">;

/** Keeps track of every client, and pairs the ones that are let in. */
export class RelayHub {
  private readonly config: Config;
  private readonly access: AccessControl;
  private readonly clients = new Set<Client>();
  private readonly sessions = new Set<RelaySession>();
  private readonly waitingRooms: WaitingRooms;
  private readonly admission: Admission;
  private readonly heartbeatTimer: NodeJS.Timeout;
  private readonly connectionLimiter: ConnectionLimiter;
  private readonly totalSpeedLimit: SpeedLimit;
  private readonly dailyBudget: DailyBudget;
  private readonly settings: TransferSettings;
  private readonly dailyTotals: DailyTotals;

  constructor({ config, dailyBudget, dailyTotals, access, settings }: RelayServices) {
    this.config = config;
    this.access = access;
    this.dailyBudget = dailyBudget;
    this.settings = settings;
    this.dailyTotals = dailyTotals;
    this.waitingRooms = new WaitingRooms(config.MAX_WAITING_CODES, room => this.refuse(room.owner, "expired"));
    this.admission = new Admission(config, this.waitingRooms, dailyBudget, access, settings);
    this.connectionLimiter = new ConnectionLimiter(config.MAX_CONNECTIONS, config.MAX_CONNECTIONS_PER_ADDRESS);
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
  addConnection(socket: WebSocket, tcpSocket: Socket, { limitKey, signInTokens }: ConnectionDetails): void {
    socket.on("error", () => socket.terminate());
    if (!this.connectionLimiter.add(limitKey)) {
      this.turnAway(socket);
      return;
    }

    const firstMessageTimer = setTimeout(() => this.refuse(client, "protocolError"), this.config.FIRST_MESSAGE_SECONDS * 1000);
    const client: Client = { socket, limitKey, signInTokens, heartbeat: new Heartbeat(socket, tcpSocket), phase: { name: "connected", firstMessageTimer } };
    this.clients.add(client);

    socket.on("message", (data, isBinary) => this.handleMessage(client, data, isBinary));
    socket.on("close", () => this.handleClose(client));
  }

  /** Takes no new transfers, and lets the running ones finish. Any that are left when the time is up are ended with a reason. */
  async drain(graceMs: number): Promise<void> {
    this.admission.stop();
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

  /** Closes every client that uses a sign-in which is ending, whatever the client is doing. */
  closeSignedIn(isEnding: (token: string) => boolean): void {
    for (const client of this.clients) {
      if (client.phase.name !== "closed" && client.signInTokens.some(isEnding)) this.refuse(client, "signedOut");
    }
  }

  /** Ends whatever a revoked invite is doing now: its waiting code and its transfer. */
  endInvite(inviteID: string): void {
    for (const { owner, identity } of this.waitingRooms.all()) {
      if (identity.kind === "guest" && identity.invite.id === inviteID) this.refuse(owner, "inviteRevoked");
    }
    for (const session of [...this.sessions]) {
      if (session.inviteID === inviteID) this.endSession(session, { reason: "inviteEnded", code: "inviteRevoked" });
    }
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
    this.countRefusal("rateLimited");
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
          this.handleReport(client, client.phase.session, data);
        }
        return;
      case "reporting":
        // Files can still be on their way when the transfer has ended.
        if (!isBinary) this.handleReport(client, client.phase.session, data);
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
      this.claim(client, result.message);
    } else {
      this.join(client, result.message);
    }
  }

  /** Takes how a transfer ended from the client that made its code. */
  private handleReport(client: Client, session: RelaySession, data: RawData): void {
    const result = reportSchema.safeParse(parseJSON(data));
    if (!result.success || client !== session.first || session.outcome) {
      this.refuse(client, "protocolError");
      return;
    }
    session.outcome = result.data.outcome;
    if (client.phase.name === "reporting") this.finishReporting(client);
  }

  private claim(client: Client, { token, role }: MessageOf<"claim">): void {
    if (token !== undefined) client.signInTokens = [token];
    const result = this.admission.checkClaim(client, role);
    if (!result.ok) {
      this.countRefusal(result.code);
      this.refuse(client, result.code);
      return;
    }
    const { sendCodeMinutes, receiveCodeMinutes } = this.settings.limits;
    const lifetimeMs = (role === "sender" ? sendCodeMinutes : receiveCodeMinutes) * ONE_MINUTE_MS;
    const room = this.waitingRooms.open(client, result.identity, role, lifetimeMs);
    if (!room) {
      this.refuse(client, "busy");
      return;
    }
    this.leavePhase(client);
    client.phase = { name: "waiting", room };
    sendToClient(client, { type: "claimed", roomNumber: room.roomNumber, expiresInMs: lifetimeMs });
  }

  private join(client: Client, { roomNumber, role }: MessageOf<"join">): void {
    const result = this.admission.checkJoin(client, roomNumber, role, this.sessions);
    if (!result.ok) {
      this.countRefusal(result.code);
      this.refuse(client, result.code);
      return;
    }

    const { room } = result;
    const invite = room.identity.kind === "guest" ? room.identity.invite : null;
    if (invite && !this.useSend(invite, room.owner, client)) return;

    this.leavePhase(room.owner, true);
    this.leavePhase(client);
    const session = new RelaySession(room.owner, client, this.createSessionLimits(invite), (limited, code) => {
      this.endSession(limited, code === "inviteExpired" ? { reason: "inviteEnded", code } : { reason: "stopped", code });
    });
    this.sessions.add(session);
    for (const side of [room.owner, client]) {
      side.phase = { name: "paired", session };
      sendToClient(side, { type: "paired" });
    }
    logEvent("transferStarted", { transfers: this.sessions.size });
  }

  /** Counts a guest's send now that someone has joined. When that fails, both sides are refused, and the send isn't used up. */
  private useSend(invite: Invite, sender: Client, receiver: Client): boolean {
    try {
      const problem = this.access.invites.useSend(invite.id);
      if (!problem) return true;
      this.refuse(sender, problem);
      this.refuse(receiver, "notFound");
    } catch (error) {
      reportError("sendNotSaved", error);
      this.refuse(sender, "busy");
      this.refuse(receiver, "busy");
    }
    return false;
  }

  /** The limits as they are now. A transfer keeps them until it ends. */
  private createSessionLimits(invite: Invite | null): SessionLimits {
    const { limits } = this.settings;
    return {
      idleMs: this.config.TRANSFER_IDLE_SECONDS * 1000,
      maxMs: this.config.TRANSFER_MAX_SECONDS * 1000,
      maxBytes: Math.min(limits.maxGBPerTransfer * GB, invite?.maxBytesPerSend ?? Infinity) * ENCRYPTED_SIZE_FACTOR,
      speedLimits: [new SpeedLimit(limits.maxMBPerSecond * MB), this.totalSpeedLimit],
      dailyBudget: this.dailyBudget,
      dailyLimits: dailyLimitsOf(limits),
      invite,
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
  private leavePhase(client: Client, isJoined = false): void {
    if (client.phase.name === "connected") {
      clearTimeout(client.phase.firstMessageTimer);
    } else if (client.phase.name === "waiting") {
      this.waitingRooms.close(client.phase.room);
      // The owner's start page always has a code to receive files, so those say nothing about how Drop is used.
      if (!isJoined && client.phase.room.role === "sender") this.dailyTotals.add("nobodyJoined");
    } else if (client.phase.name === "reporting") {
      clearTimeout(client.phase.timer);
      this.countTransfer(client.phase.session);
    }
    client.phase = { name: "closed" };
  }

  private endSession(session: RelaySession, end: SessionEnd): void {
    this.sessions.delete(session);
    const lastMessage = session.end(end);
    const { first } = session;
    const isFirstGone = (end.reason === "left" || end.reason === "refused") && end.client === first;
    if (isFirstGone || session.outcome) {
      closeClient(first, lastMessage);
      this.countTransfer(session);
    } else {
      sendToClient(first, lastMessage);
      first.phase = { name: "reporting", session, timer: setTimeout(() => this.finishReporting(first), REPORT_WITHIN_MS) };
    }
    this.dailyBudget.save();
    logEvent("transferEnded", { transfers: this.sessions.size });
  }

  private finishReporting(client: Client): void {
    this.leavePhase(client);
    closeClient(client);
  }

  /** Counts a transfer once it's known how it ended. No report means that the connection was lost. */
  private countTransfer({ outcome, movingMs, forwardedBytes }: RelaySession): void {
    this.dailyTotals.add(outcome ?? "connectionLost");
    this.dailyTotals.add("movingMs", Math.round(movingMs));
    this.dailyTotals.add("movedBytes", forwardedBytes);
  }

  private countRefusal(code: ServerErrorCode): void {
    if (code === "notFound") this.dailyTotals.add("wrongCode");
    if (code === "rateLimited") this.dailyTotals.add("tooManyTries");
    if (code === "dailyLimitReached") this.dailyTotals.add("overLimit");
  }
}
