import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import type { Readable, Writable } from "node:stream";

const PIECE_BYTES = 4096;

export interface SlowProxy {
  port: number;
  stop(): void;
}

/** Copies at a fixed speed. It reads only what it's about to write, so the sending end has to wait as it would on a slow line. */
async function copySlowly(source: Readable, destination: Writable, bytesPerSecond: number): Promise<void> {
  source.on("end", () => destination.end());
  while (!source.destroyed && !source.readableEnded) {
    const piece = source.read(Math.min(PIECE_BYTES, source.readableLength || 1)) as Buffer | null;
    if (piece) destination.write(piece);
    await new Promise(resolve => setTimeout(resolve, piece ? (piece.length / bytesPerSecond) * 1000 : 5));
  }
}

/** Sits in front of a local port, and slows what one side sends to a speed. The other direction is not slowed. */
export async function startSlowProxy(targetPort: number, slowDirection: "upload" | "download", bytesPerSecond: number): Promise<SlowProxy> {
  const sockets: Socket[] = [];
  const server = createServer(clientSide => {
    const serverSide = connect(targetPort, "localhost");
    for (const socket of [clientSide, serverSide]) {
      sockets.push(socket);
      socket.on("error", () => undefined);
      socket.on("close", () => sockets.forEach(other => other.destroy()));
    }
    const [slowSource, slowDestination] = slowDirection === "upload" ? [clientSide, serverSide] : [serverSide, clientSide];
    slowDestination.pipe(slowSource);
    void copySlowly(slowSource, slowDestination, bytesPerSecond);
  });
  server.listen(0);
  await once(server, "listening");
  return {
    port: (server.address() as AddressInfo).port,
    stop() {
      server.close();
      sockets.forEach(socket => socket.destroy());
    },
  };
}
