import type { Socket } from "node:net";
import type { WebSocket } from "ws";

/** Checks that one client is still there. */
export class Heartbeat {
  private readonly socket: WebSocket;
  private readonly tcpSocket: Socket;
  /** How much the client had sent at the last ping, or null when there is no ping to answer. */
  private bytesReadAtPing: number | null = null;

  constructor(socket: WebSocket, tcpSocket: Socket) {
    this.socket = socket;
    this.tcpSocket = tcpSocket;
  }

  /**
   * Pings the client. Returns false if nothing at all has come from it since the last ping.
   *
   * It counts bytes, not pongs. On a slow upload, a pong waits behind the client's own data, and one message
   * can take longer than the time between two pings.
   */
  beat(): boolean {
    if (this.cannotAnswer()) {
      this.bytesReadAtPing = null;
      return true;
    }
    const { bytesRead } = this.tcpSocket;
    if (bytesRead === this.bytesReadAtPing) return false;
    this.bytesReadAtPing = bytesRead;
    this.socket.ping();
    return true;
  }

  /** The server isn't reading from a paused socket, and a ping waits behind data that hasn't reached a slow client yet. */
  private cannotAnswer(): boolean {
    return this.socket.isPaused || this.socket.bufferedAmount > 0;
  }
}
