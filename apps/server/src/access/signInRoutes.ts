import { signInRequestSchema, type WhoAmI } from "@drop/protocol/server";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import type { Config } from "../config";
import { errorResponse, requireClientAddress, type HTTPEnvironment } from "../httpEnvironment";
import { ONE_MINUTE_MS, RateLimiter } from "../limits/rateLimiter";
import type { TransferSettings } from "../limits/transferSettings";
import { logEvent } from "../logger";
import type { RelayHub } from "../relay/hub";
import type { AccessControl, Identity } from "./accessControl";
import { stateOf } from "./invites";
import { createCookieOptions, GUEST_COOKIE, OWNER_COOKIE, readSignInTokens, requireOwner } from "./signInTokens";

const GB = 1_000_000_000;
const WRONG_PASSWORDS_ALLOWED = 5;
const LOCKOUT_MS = 15 * ONE_MINUTE_MS;
const ONE_DAY_SECONDS = 86_400;
const BROWSER_SIGN_IN_SECONDS = 30 * ONE_DAY_SECONDS;
const COMMAND_LINE_SIGN_IN_SECONDS = 365 * ONE_DAY_SECONDS;

function describeIdentity(identity: Identity | null, settings: TransferSettings): WhoAmI {
  if (!identity) return { role: "nobody" };
  if (identity.kind === "owner") return { role: "owner", isPaused: settings.isPaused };
  const { invite } = identity;
  const maxBytesPerSend = Math.min(invite.maxBytesPerSend, settings.limits.maxGBPerTransfer * GB);
  return { role: "guest", invite: { state: stateOf(invite), sendsLeft: invite.maxSends - invite.usedSends, maxBytesPerSend, expiresAt: invite.expiresAt } };
}

/** Signing in as the owner, and signing out. */
export function createSignInRoutes(config: Config, access: AccessControl, hub: RelayHub, settings: TransferSettings): Hono<HTTPEnvironment> {
  const routes = new Hono<HTTPEnvironment>();
  const signInLimiter = new RateLimiter(WRONG_PASSWORDS_ALLOWED, LOCKOUT_MS);
  const cookieOptions = createCookieOptions(config);

  routes.post("/sign-in", requireClientAddress(config), async context => {
    // Counted before anything is awaited, or many requests at once could all get in before the first one fails.
    const limitKey = context.get("limitKey");
    if (!signInLimiter.allow(limitKey)) return errorResponse(context, 429, "rateLimited");

    const request = signInRequestSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return errorResponse(context, 400, "badRequest");
    if (access.owner.isBusy) return errorResponse(context, 503, "busy");
    if (!(await access.owner.isPassword(request.data.password))) {
      logEvent("signInFailed");
      return errorResponse(context, 401, "wrongPassword");
    }

    signInLimiter.reset(limitKey);
    logEvent("signedIn");
    if (request.data.client === "commandLine") {
      return context.json({ token: access.owner.createToken(COMMAND_LINE_SIGN_IN_SECONDS * 1000) });
    }
    setCookie(context, OWNER_COOKIE, access.owner.createToken(BROWSER_SIGN_IN_SECONDS * 1000), { ...cookieOptions, maxAge: BROWSER_SIGN_IN_SECONDS });
    return context.body(null, 204);
  });

  routes.post("/sign-out", context => {
    deleteCookie(context, OWNER_COOKIE, cookieOptions);
    deleteCookie(context, GUEST_COOKIE, cookieOptions);
    return context.body(null, 204);
  });

  routes.post("/sign-out-everywhere", requireOwner(access), context => {
    // The sockets come first, because their tokens can't be recognised afterwards.
    hub.closeSignedIn(token => access.owner.isOwnerToken(token));
    access.owner.endEverySignIn();
    deleteCookie(context, OWNER_COOKIE, cookieOptions);
    logEvent("signedOutEverywhere");
    return context.body(null, 204);
  });

  routes.get("/me", context => context.json(describeIdentity(access.identify(readSignInTokens(context)), settings)));

  return routes;
}
