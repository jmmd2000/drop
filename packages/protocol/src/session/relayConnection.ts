import { DropError } from "../format/errors";
import { PROTOCOL_VERSION, serverMessageSchema, type ClientMessage, type ServerMessage } from "../format/serverMessages";
import { AsyncQueue } from "./asyncQueue";
import { runCancellable } from "./cancelling";
import { MAX_UNREAD_FRAMES, type Transport } from "./transport";

/** The relay's address on a site, such as wss://drop.example.com/ws for https://drop.example.com. */
function relayURL(siteURL: string): URL {
  const url = new URL("/ws", siteURL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url;
}

/** One WebSocket to the server. It meets the other side first, and then carries frames to it. */
export class RelayConnection implements Transport {
  private readonly socket: WebSocket;
  private readonly serverMessages = new AsyncQueue<ServerMessage>();
  private readonly frames = new AsyncQueue<Uint8Array<ArrayBuffer>>(MAX_UNREAD_FRAMES);

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event: MessageEvent<string | ArrayBuffer>) => this.handleMessage(event.data));
    socket.addEventListener("close", () => this.fail(new DropError("connectionLost", "The connection to the server closed")));
  }

  static connect(siteURL: string, signal?: AbortSignal): Promise<RelayConnection> {
    const socket = new WebSocket(relayURL(siteURL));
    socket.binaryType = "arraybuffer";
    const connection = new RelayConnection(socket);
    const opened = new Promise<RelayConnection>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(connection));
      socket.addEventListener("error", () => reject(new DropError("serverUnreachable", `Could not connect to ${siteURL}`)));
    });
    return runCancellable(
      signal,
      () => socket.close(),
      () => opened
    );
  }

  /** Asks for a room number to share. */
  async claim(token?: string): Promise<{ roomNumber: string; expiresInMs: number }> {
    this.sendToServer({ type: "claim", version: PROTOCOL_VERSION, token });
    const message = await this.serverMessages.next();
    if (message.type !== "claimed") throw new DropError("protocolError", `The server sent ${message.type} in answer to a claim`);
    return message;
  }

  /** Joins the client that is waiting on a room number. */
  async join(roomNumber: string): Promise<void> {
    this.sendToServer({ type: "join", version: PROTOCOL_VERSION, roomNumber });
    await this.waitForPeer();
  }

  /** Waits for someone to join the room that this side claimed. */
  async waitForPeer(): Promise<void> {
    const message = await this.serverMessages.next();
    if (message.type !== "paired") throw new DropError("protocolError", `The server sent ${message.type} when a peer was due`);
  }

  async send(frame: Uint8Array<ArrayBuffer>): Promise<void> {
    if (this.socket.readyState !== WebSocket.OPEN) throw new DropError("connectionLost", "The connection to the server is closed");
    this.socket.send(frame);
  }

  receive(): Promise<Uint8Array<ArrayBuffer>> {
    return this.frames.next();
  }

  close(): void {
    this.socket.close();
  }

  private sendToServer(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  private handleMessage(data: string | ArrayBuffer): void {
    if (typeof data !== "string") {
      this.frames.push(new Uint8Array(data));
      // Nothing reads a queue that is over its limit, so the socket would only waste bandwidth.
      if (this.frames.failure) this.close();
      return;
    }

    const message = readServerMessage(data);
    if (!message) {
      this.fail(new DropError("protocolError", "The server sent something this side can't read"));
    } else if (message.type === "error") {
      this.fail(new DropError(message.code, `The server ended the connection: ${message.code}`));
    } else if (message.type === "peerLeft") {
      this.fail(new DropError("connectionLost", "The other side left"));
    } else {
      this.serverMessages.push(message);
    }
  }

  private fail(error: DropError): void {
    this.serverMessages.fail(error);
    this.frames.fail(error);
  }
}

function readServerMessage(text: string): ServerMessage | null {
  try {
    return serverMessageSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}
