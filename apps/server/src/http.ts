import type { DatabaseSync } from "node:sqlite";
import { upgradeWebSocket, type HttpBindings } from "@hono/node-server";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { WebSocket } from "ws";
import { version } from "../../../package.json";
import type { Config } from "./config";
import { limitKeyFor, readClientAddress } from "./limits/clientAddress";
import type { RelayHub } from "./relay/hub";

const MAX_API_BODY_BYTES = 16 * 1024;

interface AppEnvironment {
  Bindings: HttpBindings;
  Variables: {
    /** What limits count this client by. */
    limitKey: string;
  };
}

/** Finds out who is connecting. A request that should have come through the proxy and didn't is refused. */
function requireClientAddress(config: Config): MiddlewareHandler<AppEnvironment> {
  return async (context, next) => {
    const address = readClientAddress(context.req.header("x-forwarded-for"), context.env.incoming.socket.remoteAddress, config.TRUSTED_PROXIES);
    if (!address) return context.text("Bad Request", 400);
    context.set("limitKey", limitKeyFor(address));
    await next();
  };
}

/** Refuses pages from other sites. A browser always sends its page's origin, and the command line sends none. */
function refuseOtherOrigins(config: Config): MiddlewareHandler<AppEnvironment> {
  return async (context, next) => {
    const origin = context.req.header("origin");
    if (origin !== undefined && origin !== config.PUBLIC_ORIGIN) return context.text("Forbidden", 403);
    await next();
  };
}

/** The routes. The relay's own rules are in the hub. */
export function createHTTPApp(config: Config, hub: RelayHub, database: DatabaseSync): Hono<AppEnvironment> {
  const app = new Hono<AppEnvironment>();

  app.use("/api/*", bodyLimit({ maxSize: MAX_API_BODY_BYTES, onError: context => context.json({ error: "tooLarge" }, 413) }));

  app.get("/api/health", context => {
    context.header("Cache-Control", "no-store");
    try {
      database.prepare("SELECT 1").get();
    } catch {
      return context.json({ status: "unhealthy", version }, 503);
    }
    return context.json({ status: "ok", version });
  });

  app.all("/api/*", context => context.json({ error: "notFound" }, 404));

  app.get(
    "/ws",
    refuseOtherOrigins(config),
    requireClientAddress(config),
    upgradeWebSocket((context: Context<AppEnvironment>) => ({
      onOpen: (_event, connection) => {
        // The hub takes the ws socket itself, because the wrapper can't pause, ping or cut off a socket.
        const socket = connection.raw as WebSocket;
        hub.addConnection(socket, context.env.incoming.socket, context.get("limitKey"));
      },
    }))
  );

  return app;
}
