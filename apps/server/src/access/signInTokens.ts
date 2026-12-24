import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import type { Config } from "../config";
import { errorResponse } from "../httpEnvironment";
import type { AccessControl } from "./accessControl";

/** Two cookies, so that opening an invite doesn't sign the owner out. */
export const OWNER_COOKIE = "drop_owner";
export const GUEST_COOKIE = "drop_guest";

/** No script can read these cookies, and a browser never sends them along with a request from another site. */
export function createCookieOptions(config: Config): CookieOptions {
  return { httpOnly: true, sameSite: "Strict", secure: config.PUBLIC_ORIGIN.startsWith("https:"), path: "/" };
}

/** Every sign-in that comes with a request: a browser's cookies, or the header that the command line sends. */
export function readSignInTokens(context: Context): string[] {
  const bearerToken = context.req.header("authorization")?.replace(/^Bearer /, "");
  return [getCookie(context, OWNER_COOKIE), getCookie(context, GUEST_COOKIE), bearerToken].filter(token => token !== undefined);
}

export function requireOwner(access: AccessControl): MiddlewareHandler {
  return async (context, next) => {
    if (access.identify(readSignInTokens(context))?.kind !== "owner") return errorResponse(context, 401, "signInRequired");
    await next();
  };
}
