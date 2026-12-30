import { once } from "node:events";
import { PROTOCOL_VERSION, serverMessageSchema, type ServerMessage, type TransferRole } from "@drop/protocol/server";
import { WebSocket, type ClientOptions } from "ws";
import type { TestApp } from "./startTestApp";

/** A raw connection to a real server, for tests that need to send things a proper client never would. */
export class TestClient {
  readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  readonly binaryMessages: Buffer[] = [];

  private readonly ownerToken: string;

  private constructor(socket: WebSocket, ownerToken: string) {
    this.socket = socket;
    this.ownerToken = ownerToken;
    socket.on("message", (data, isBinary) => {
      if (isBinary) {
        this.binaryMessages.push(data as Buffer);
      } else {
        this.messages.push(serverMessageSchema.parse(JSON.parse(data.toString())));
      }
    });
  }

  /** Connects to a running app, or to anything in front of it that has a port. */
  static async connect({ port, ownerToken }: Pick<TestApp, "port" | "ownerToken">, options: ClientOptions = {}): Promise<TestClient> {
    const client = new TestClient(new WebSocket(`ws://localhost:${port}/ws`, options), ownerToken);
    await once(client.socket, "open");
    return client;
  }

  /** Two clients that the server has paired. */
  static async connectPair(app: TestApp): Promise<{ sender: TestClient; receiver: TestClient }> {
    const sender = await TestClient.connect(app);
    const receiver = await TestClient.connect(app);
    receiver.join(await sender.claim());
    while (sender.messages.at(-1)?.type !== "paired") {
      await once(sender.socket, "message");
    }
    return { sender, receiver };
  }

  get isClosed(): boolean {
    return this.socket.readyState === WebSocket.CLOSED;
  }

  sendJSON(message: unknown): void {
    this.socket.send(JSON.stringify(message));
  }

  sendClaim(token: string | undefined = this.ownerToken, role?: TransferRole): void {
    this.sendJSON({ type: "claim", version: PROTOCOL_VERSION, token, role });
  }

  /** Claims a room as the owner, and gives its number. */
  async claim(role?: TransferRole): Promise<string> {
    this.sendClaim(this.ownerToken, role);
    while (true) {
      const [message] = this.messages;
      if (message?.type === "claimed") return message.roomNumber;
      if (message) throw new Error(`Expected a room, not ${JSON.stringify(message)}`);
      await once(this.socket, "message");
    }
  }

  join(roomNumber: string, role?: TransferRole): void {
    this.sendJSON({ type: "join", version: PROTOCOL_VERSION, roomNumber, role });
  }
}
