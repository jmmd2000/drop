import { signInRequestSchema, type WhoAmI } from "@drop/protocol/server";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import type { Config } from "../config";
import { errorResponse, requireClientAddress, type HTTPEnvironment } from "../httpEnvironment";
import { ONE_MINUTE_MS, RateLimiter } from "../limits/rateLimiter";
import { logEvent } from "../logger";
import type { RelayHub } from "../relay/hub";
import type { OwnerAccess } from "./ownerAccess";

export const OWNER_COOKIE = "drop_owner";

const WRONG_PASSWORDS_ALLOWED = 5;
const LOCKOUT_MS = 15 * ONE_MINUTE_MS;
const ONE_DAY_SECONDS = 86_400;
const BROWSER_SIGN_IN_SECONDS = 30 * ONE_DAY_SECONDS;
const COMMAND_LINE_SIGN_IN_SECONDS = 365 * ONE_DAY_SECONDS;

/** The browser's cookie, or the token that the command line sends in a header. */
function readSignInToken(context: Context): string | undefined {
  return getCookie(context, OWNER_COOKIE) ?? context.req.header("authorization")?.replace(/^Bearer /, "");
}

function requireOwner(ownerAccess: OwnerAccess): MiddlewareHandler<HTTPEnvironment> {
  return async (context, next) => {
    if (!ownerAccess.isOwnerToken(readSignInToken(context))) return errorResponse(context, 401, "signInRequired");
    await next();
  };
}

/** Signing in and out. */
export function createAccessRoutes(config: Config, ownerAccess: OwnerAccess, hub: RelayHub): Hono<HTTPEnvironment> {
  const routes = new Hono<HTTPEnvironment>();
  const signInLimiter = new RateLimiter(WRONG_PASSWORDS_ALLOWED, LOCKOUT_MS);
  const cookieOptions: CookieOptions = { httpOnly: true, sameSite: "Strict", secure: config.PUBLIC_ORIGIN.startsWith("https:"), path: "/" };

  routes.post("/sign-in", requireClientAddress(config), async context => {
    // Counted before anything is awaited, or many requests at once could all get in before the first one fails.
    const limitKey = context.get("limitKey");
    if (!signInLimiter.allow(limitKey)) return errorResponse(context, 429, "rateLimited");

    const request = signInRequestSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return errorResponse(context, 400, "badRequest");
    if (ownerAccess.isBusy) return errorResponse(context, 503, "busy");
    if (!(await ownerAccess.isPassword(request.data.password))) {
      logEvent("signInFailed");
      return errorResponse(context, 401, "wrongPassword");
    }

    signInLimiter.reset(limitKey);
    logEvent("signedIn");
    if (request.data.client === "commandLine") {
      return context.json({ token: ownerAccess.createToken(COMMAND_LINE_SIGN_IN_SECONDS * 1000) });
    }
    setCookie(context, OWNER_COOKIE, ownerAccess.createToken(BROWSER_SIGN_IN_SECONDS * 1000), { ...cookieOptions, maxAge: BROWSER_SIGN_IN_SECONDS });
    return context.body(null, 204);
  });

  routes.post("/sign-out", context => {
    deleteCookie(context, OWNER_COOKIE, cookieOptions);
    return context.body(null, 204);
  });

  routes.post("/sign-out-everywhere", requireOwner(ownerAccess), context => {
    // The sockets come first, because their tokens can't be recognised afterwards.
    hub.closeSignedIn(token => ownerAccess.isOwnerToken(token));
    ownerAccess.endEverySignIn();
    deleteCookie(context, OWNER_COOKIE, cookieOptions);
    logEvent("signedOutEverywhere");
    return context.body(null, 204);
  });

  routes.get("/me", context => {
    const whoAmI: WhoAmI = { role: ownerAccess.isOwnerToken(readSignInToken(context)) ? "owner" : "nobody" };
    return context.json(whoAmI);
  });

  return routes;
}
