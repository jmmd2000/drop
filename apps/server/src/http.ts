import type { DatabaseSync } from "node:sqlite";
import { upgradeWebSocket } from "@hono/node-server";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie } from "hono/cookie";
import type { WebSocket } from "ws";
import { version } from "../../../package.json";
import type { OwnerAccess } from "./access/ownerAccess";
import { createAccessRoutes, OWNER_COOKIE } from "./access/routes";
import type { Config } from "./config";
import { errorResponse, requireClientAddress, type HTTPEnvironment } from "./httpEnvironment";
import type { RelayHub } from "./relay/hub";

const MAX_API_BODY_BYTES = 16 * 1024;

export interface HTTPServices {
  config: Config;
  hub: RelayHub;
  database: DatabaseSync;
  ownerAccess: OwnerAccess;
}

/** Lets a request change something only when it says that it comes from the site itself. A browser won't let another site say so. */
function requireOwnOrigin(config: Config): MiddlewareHandler<HTTPEnvironment> {
  return async (context, next) => {
    const canChangeNothing = context.req.method === "GET" || context.req.method === "HEAD";
    if (!canChangeNothing && context.req.header("origin") !== config.PUBLIC_ORIGIN) return errorResponse(context, 403, "otherSite");
    await next();
  };
}

/** Refuses sockets from pages on other sites. A browser always sends its page's origin, and the command line sends none. */
function refuseOtherOrigins(config: Config): MiddlewareHandler<HTTPEnvironment> {
  return async (context, next) => {
    const origin = context.req.header("origin");
    if (origin !== undefined && origin !== config.PUBLIC_ORIGIN) return errorResponse(context, 403, "otherSite");
    await next();
  };
}

const preventCaching: MiddlewareHandler = async (context, next) => {
  await next();
  context.header("Cache-Control", "no-store");
};

/** The routes. The relay's own rules are in the hub. */
export function createHTTPApp({ config, hub, database, ownerAccess }: HTTPServices): Hono<HTTPEnvironment> {
  const app = new Hono<HTTPEnvironment>();

  app.use("/api/*", preventCaching, bodyLimit({ maxSize: MAX_API_BODY_BYTES, onError: context => errorResponse(context, 413, "tooLarge") }), requireOwnOrigin(config));

  app.get("/api/health", context => {
    try {
      database.prepare("SELECT 1").get();
    } catch {
      return context.json({ status: "unhealthy", version }, 503);
    }
    return context.json({ status: "ok", version });
  });

  app.route("/api", createAccessRoutes(config, ownerAccess, hub));
  app.all("/api/*", context => errorResponse(context, 404, "notFound"));

  app.get(
    "/ws",
    refuseOtherOrigins(config),
    requireClientAddress(config),
    upgradeWebSocket((context: Context<HTTPEnvironment>) => ({
      onOpen: (_event, connection) => {
        // The hub takes the ws socket itself, because the wrapper can't pause, ping or cut off a socket.
        const socket = connection.raw as WebSocket;
        hub.addConnection(socket, context.env.incoming.socket, { limitKey: context.get("limitKey"), signInToken: getCookie(context, OWNER_COOKIE) });
      },
    }))
  );

  return app;
}
