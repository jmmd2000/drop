import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { MAX_FRAME_BYTES } from "@drop/protocol/server";
import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import type { Config } from "./config";
import { createHTTPApp } from "./http";
import { RelayHub } from "./relay/hub";
import { openDatabase } from "./store/database";

export interface RunningApp {
  port: number;
  hub: RelayHub;
  stop(): Promise<void>;
}

/** Starts the HTTP server and the relay, and resolves once it accepts connections. */
export async function startApp(config: Config): Promise<RunningApp> {
  const database = openDatabase(config.DATABASE_PATH);
  const hub = new RelayHub(config);
  // Encrypted data doesn't compress, so compression would only cost time.
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false });
  const server = serve({ fetch: createHTTPApp(config, hub, database).fetch, port: config.PORT, websocket: { server: webSocketServer } });
  await once(server, "listening");

  return {
    port: (server.address() as AddressInfo).port,
    hub,
    async stop() {
      hub.stop();
      server.close();
      await once(server, "close");
      database.close();
    },
  };
}
