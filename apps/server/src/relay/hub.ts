import type { WebSocket } from "ws";

/** Keeps track of every open socket. */
export class RelayHub {
  private readonly sockets = new Set<WebSocket>();

  get connectionCount(): number {
    return this.sockets.size;
  }

  addConnection(socket: WebSocket): void {
    this.sockets.add(socket);
    socket.on("close", () => this.sockets.delete(socket));
    socket.on("error", () => socket.terminate());
  }

  /** Cuts off every socket. */
  stop(): void {
    for (const socket of this.sockets) {
      socket.terminate();
    }
  }
}
