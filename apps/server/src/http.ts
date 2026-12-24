import { upgradeWebSocket, type HttpBindings } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { WebSocket } from "ws";
import { version } from "../../../package.json";
import type { Config } from "./config";
import type { RelayHub } from "./relay/hub";

const MAX_API_BODY_BYTES = 16 * 1024;

/** The routes. The relay's own rules are in the hub. */
export function createHTTPApp(config: Config, hub: RelayHub): Hono<{ Bindings: HttpBindings }> {
  const app = new Hono<{ Bindings: HttpBindings }>();

  app.use("/api/*", bodyLimit({ maxSize: MAX_API_BODY_BYTES, onError: context => context.json({ error: "tooLarge" }, 413) }));

  app.get("/api/health", context => {
    context.header("Cache-Control", "no-store");
    return context.json({ status: "ok", version });
  });

  app.all("/api/*", context => context.json({ error: "notFound" }, 404));

  app.get(
    "/ws",
    async (context, next) => {
      // A browser always sends its page's origin. The command line sends none.
      const origin = context.req.header("origin");
      if (origin !== undefined && origin !== config.PUBLIC_ORIGIN) return context.text("Forbidden", 403);
      await next();
    },
    upgradeWebSocket((context: Context<{ Bindings: HttpBindings }>) => ({
      onOpen: (_event, connection) => {
        // The hub takes the ws socket itself, because the wrapper can't pause, ping or cut off a socket.
        const socket = connection.raw as WebSocket;
        hub.addConnection(socket, context.env.incoming.socket);
      },
    }))
  );

  return app;
}
