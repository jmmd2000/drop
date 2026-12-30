import { z } from "./zod";

/** The site's HTTP API. Everything in it is JSON. */

/** A browser gets a cookie, and the command line gets the token itself. */
const clientKindSchema = z.enum(["browser", "commandLine"]);

export const signInRequestSchema = z.object({ password: z.string().max(1000), client: clientKindSchema });
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** The answer to a sign-in from the command line. */
export const tokenResponseSchema = z.object({ token: z.string() });

/** What the owner fills in to make an invite. */
export const newInviteRequestSchema = z.object({
  /** Tells the owner whose invite it is. */
  label: z.string().trim().min(1).max(100),
  maxSends: z.number().int().min(1).max(100),
  days: z.number().int().min(1).max(90),
  maxGBPerSend: z.number().int().min(1).max(20),
});
export type NewInviteRequest = z.infer<typeof newInviteRequestSchema>;

export const inviteStateSchema = z.enum(["active", "usedUp", "expired", "revoked"]);
export type InviteState = z.infer<typeof inviteStateSchema>;

/** One invite, as the owner sees it. `expiresAt` is in milliseconds since 1970. */
export const inviteSummarySchema = z.object({
  id: z.string(),
  label: z.string(),
  maxSends: z.number(),
  usedSends: z.number(),
  maxBytesPerSend: z.number(),
  expiresAt: z.number(),
  state: inviteStateSchema,
});
export type InviteSummary = z.infer<typeof inviteSummarySchema>;

export const inviteListSchema = z.object({ invites: z.array(inviteSummarySchema) });

/** The link that the guest gets. The server can't show it again. */
export const createdInviteSchema = z.object({ link: z.string() });

/** The secret is the part of the link after the #. */
export const openInviteRequestSchema = z.object({ secret: z.string().max(200) });

/** Who the server takes this client for. */
export const whoAmISchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("owner"), isPaused: z.boolean() }),
  z.object({ role: z.literal("guest"), invite: z.object({ state: inviteStateSchema, sendsLeft: z.number(), maxBytesPerSend: z.number(), expiresAt: z.number() }) }),
  z.object({ role: z.literal("nobody") }),
]);
export type WhoAmI = z.infer<typeof whoAmISchema>;

/** What the health route says about the server. `builtAt` is empty when it runs from source. */
export const buildSchema = z.object({ version: z.string(), builtAt: z.string() });
export type Build = z.infer<typeof buildSchema>;

export const apiErrorCodeSchema = z.enum(["badRequest", "busy", "inviteExpired", "inviteRevoked", "notFound", "otherSite", "rateLimited", "signInRequired", "tooLarge", "wrongPassword"]);
export type APIErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorSchema = z.object({ error: apiErrorCodeSchema });
