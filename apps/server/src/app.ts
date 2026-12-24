import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { MAX_FRAME_BYTES } from "@drop/protocol/server";
import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import { OwnerAccess } from "./access/ownerAccess";
import { loadSigningKey } from "./access/signingKey";
import type { Config } from "./config";
import { createHTTPApp } from "./http";
import { DailyBudget } from "./limits/dailyBudget";
import { RelayHub } from "./relay/hub";
import { openDatabase } from "./store/database";
import { SettingsStore } from "./store/settingsStore";
import { UsageStore } from "./store/usageStore";

export interface RunningApp {
  port: number;
  hub: RelayHub;
  ownerAccess: OwnerAccess;
  stop(): Promise<void>;
}

/** Starts the HTTP server and the relay, and resolves once it accepts connections. */
export async function startApp(config: Config): Promise<RunningApp> {
  const database = openDatabase(config.DATABASE_PATH);
  const dailyBudget = new DailyBudget(config.MAX_BYTES_PER_DAY_PER_ADDRESS, config.MAX_BYTES_PER_DAY, new UsageStore(database));
  const settings = new SettingsStore(database);
  const ownerAccess = await OwnerAccess.create(config.OWNER_PASSWORD, loadSigningKey(settings), settings);
  const hub = new RelayHub(config, dailyBudget, ownerAccess);
  // Encrypted data doesn't compress, so compression would only cost time.
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false });
  const server = serve({ fetch: createHTTPApp({ config, hub, database, ownerAccess }).fetch, port: config.PORT, websocket: { server: webSocketServer } });
  await once(server, "listening");

  return {
    port: (server.address() as AddressInfo).port,
    hub,
    ownerAccess,
    async stop() {
      hub.stop();
      dailyBudget.save();
      server.close();
      await once(server, "close");
      database.close();
    },
  };
}
