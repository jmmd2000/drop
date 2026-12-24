import { z } from "zod";

/** The site's HTTP API. Everything in it is JSON. */

/** A browser gets a cookie, and the command line gets the token itself. */
const clientKindSchema = z.enum(["browser", "commandLine"]);

export const signInRequestSchema = z.object({ password: z.string().max(1000), client: clientKindSchema });
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** The answer to a sign-in from the command line. */
export const tokenResponseSchema = z.object({ token: z.string() });

/** Who the server takes this client for. */
export const whoAmISchema = z.discriminatedUnion("role", [z.object({ role: z.literal("owner") }), z.object({ role: z.literal("nobody") })]);
export type WhoAmI = z.infer<typeof whoAmISchema>;

export const apiErrorCodeSchema = z.enum(["badRequest", "busy", "notFound", "otherSite", "rateLimited", "signInRequired", "tooLarge", "wrongPassword"]);
export type APIErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorSchema = z.object({ error: apiErrorCodeSchema });
