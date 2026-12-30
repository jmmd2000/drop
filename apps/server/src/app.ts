import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { MAX_FRAME_BYTES } from "@drop/protocol/server";
import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import { AccessControl } from "./access/accessControl";
import { Invites } from "./access/invites";
import { OwnerAccess } from "./access/ownerAccess";
import { deriveKey, loadSigningKey } from "./access/signingKey";
import type { Config } from "./config";
import { reportError } from "./errorReporting";
import { createHTTPApp } from "./http";
import { DailyBudget } from "./limits/dailyBudget";
import { TransferSettings } from "./limits/transferSettings";
import { RelayHub } from "./relay/hub";
import { openDatabase } from "./store/database";
import { DailyTotals } from "./stats/dailyTotals";
import { InviteStore } from "./store/inviteStore";
import { SettingsStore } from "./store/settingsStore";
import { TotalsStore } from "./store/totalsStore";
import { UsageStore } from "./store/usageStore";

const ONE_DAY_MS = 86_400_000;

export interface RunningApp {
  port: number;
  hub: RelayHub;
  access: AccessControl;
  transferSettings: TransferSettings;
  stop(): Promise<void>;
}

/** Removes old invites now, and once a day from then on. */
function startCleanup(invites: Invites): NodeJS.Timeout {
  const removeOldInvites = (): void => {
    try {
      invites.removeOld();
    } catch (error) {
      // The next day tries again. Without this, a full disk would stop the server and every transfer.
      reportError("cleanupFailed", error);
    }
  };
  removeOldInvites();
  return setInterval(removeOldInvites, ONE_DAY_MS);
}

/** Starts the HTTP server and the relay, and resolves once it accepts connections. */
export async function startApp(config: Config): Promise<RunningApp> {
  const database = openDatabase(config.DATABASE_PATH);
  const dailyBudget = new DailyBudget(new UsageStore(database));
  const settings = new SettingsStore(database);
  const transferSettings = new TransferSettings(settings);
  const signingKey = loadSigningKey(settings);
  const access = new AccessControl(await OwnerAccess.create(config.OWNER_PASSWORD, signingKey, settings), new Invites(new InviteStore(database), deriveKey(signingKey, "guest tokens")));
  const cleanupTimer = startCleanup(access.invites);
  const dailyTotals = new DailyTotals(new TotalsStore(database));
  const hub = new RelayHub({ config, dailyBudget, dailyTotals, access, settings: transferSettings });
  // Encrypted data doesn't compress, so compression would only cost time.
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false });
  const server = serve({ fetch: createHTTPApp({ config, hub, database, access, transferSettings, dailyBudget, dailyTotals }).fetch, port: config.PORT, websocket: { server: webSocketServer } });
  await once(server, "listening");

  return {
    port: (server.address() as AddressInfo).port,
    hub,
    access,
    transferSettings,
    async stop() {
      clearInterval(cleanupTimer);
      hub.stop();
      dailyBudget.save();
      dailyTotals.stop();
      server.close();
      await once(server, "close");
      database.close();
    },
  };
}
