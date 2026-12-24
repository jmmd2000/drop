import type { APIErrorCode } from "@drop/protocol/server";
import type { HttpBindings } from "@hono/node-server";
import type { Context, MiddlewareHandler } from "hono";
import type { Config } from "./config";
import { limitKeyFor, readClientAddress } from "./limits/clientAddress";

/** What every route can read from its context. */
export interface HTTPEnvironment {
  Bindings: HttpBindings;
  Variables: {
    /** What limits count this client by. Only routes behind `requireClientAddress` have it. */
    limitKey: string;
  };
}

export function errorResponse(context: Context, status: 400 | 401 | 403 | 404 | 410 | 413 | 429 | 503, error: APIErrorCode): Response {
  return context.json({ error }, status);
}

/** Finds out who is connecting. A request that should have come through the proxy and didn't is refused. */
export function requireClientAddress(config: Config): MiddlewareHandler<HTTPEnvironment> {
  return async (context, next) => {
    const address = readClientAddress(context.req.header("x-forwarded-for"), context.env.incoming.socket.remoteAddress, config.TRUSTED_PROXIES);
    if (!address) return errorResponse(context, 400, "badRequest");
    context.set("limitKey", limitKeyFor(address));
    await next();
  };
}
