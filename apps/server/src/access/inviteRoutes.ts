import { newInviteRequestSchema, openInviteRequestSchema } from "@drop/protocol/server";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import type { Config } from "../config";
import { errorResponse, requireClientAddress, type HTTPEnvironment } from "../httpEnvironment";
import { ONE_MINUTE_MS, RateLimiter } from "../limits/rateLimiter";
import { logEvent } from "../logger";
import type { RelayHub } from "../relay/hub";
import type { AccessControl } from "./accessControl";
import { stateOf } from "./invites";
import { createCookieOptions, GUEST_COOKIE, requireOwner } from "./signInTokens";

const WRONG_SECRETS_ALLOWED = 10;
const LOCKOUT_MS = 15 * ONE_MINUTE_MS;

/** Making invites, listing and revoking them, and opening one as a guest. */
export function createInviteRoutes(config: Config, access: AccessControl, hub: RelayHub): Hono<HTTPEnvironment> {
  const routes = new Hono<HTTPEnvironment>();
  // Not the limiter for passwords, or a guest who shares the owner's address could lock the owner out.
  const openLimiter = new RateLimiter(WRONG_SECRETS_ALLOWED, LOCKOUT_MS);

  routes.get("/invites", requireOwner(access), context => context.json({ invites: access.invites.list() }));

  routes.post("/invites", requireOwner(access), async context => {
    const request = newInviteRequestSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return errorResponse(context, 400, "badRequest");
    const secret = access.invites.create(request.data);
    logEvent("inviteCreated");
    // A browser never sends what comes after the #, so the secret can't end up in anyone's logs.
    return context.json({ link: `${config.PUBLIC_ORIGIN}/invite#${secret}` }, 201);
  });

  routes.delete("/invites/:id", requireOwner(access), context => {
    const id = context.req.param("id");
    if (!access.invites.revoke(id)) return errorResponse(context, 404, "notFound");
    hub.endInvite(id);
    logEvent("inviteRevoked");
    return context.body(null, 204);
  });

  routes.post("/invites/open", requireClientAddress(config), async context => {
    const limitKey = context.get("limitKey");
    if (!openLimiter.allow(limitKey)) return errorResponse(context, 429, "rateLimited");

    const request = openInviteRequestSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return errorResponse(context, 400, "badRequest");
    const invite = access.invites.findBySecret(request.data.secret);
    if (!invite) return errorResponse(context, 404, "notFound");
    openLimiter.reset(limitKey);

    const state = stateOf(invite);
    if (state === "revoked") return errorResponse(context, 410, "inviteRevoked");
    if (state === "expired") return errorResponse(context, 410, "inviteExpired");
    setCookie(context, GUEST_COOKIE, access.invites.createToken(invite), { ...createCookieOptions(config), expires: new Date(invite.expiresAt) });
    logEvent("inviteOpened");
    return context.body(null, 204);
  });

  return routes;
}
