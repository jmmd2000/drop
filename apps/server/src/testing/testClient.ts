import { once } from "node:events";
import { PROTOCOL_VERSION, serverMessageSchema, type ServerMessage } from "@drop/protocol/server";
import { WebSocket } from "ws";
import type { RunningApp } from "../app";

/** A raw connection to a real server, for tests that need to send things a proper client never would. */
export class TestClient {
  readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on("message", (data, isBinary) => {
      if (!isBinary) this.messages.push(serverMessageSchema.parse(JSON.parse(data.toString())));
    });
  }

  static async connect(app: RunningApp): Promise<TestClient> {
    const client = new TestClient(new WebSocket(`ws://localhost:${app.port}/ws`));
    await once(client.socket, "open");
    return client;
  }

  get isClosed(): boolean {
    return this.socket.readyState === WebSocket.CLOSED;
  }

  sendJSON(message: unknown): void {
    this.socket.send(JSON.stringify(message));
  }

  /** Claims a room and gives its number. */
  async claim(): Promise<string> {
    this.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
    while (true) {
      const [message] = this.messages;
      if (message?.type === "claimed") return message.roomNumber;
      if (message) throw new Error(`Expected a room, not ${JSON.stringify(message)}`);
      await once(this.socket, "message");
    }
  }

  join(roomNumber: string): void {
    this.sendJSON({ type: "join", version: PROTOCOL_VERSION, roomNumber });
  }
}
