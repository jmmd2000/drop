import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const tokenPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("owner"), expiresAt: z.number() }),
  z.object({ kind: z.literal("guest"), inviteID: z.string(), expiresAt: z.number() }),
]);
export type TokenPayload = z.infer<typeof tokenPayloadSchema>;

function sign(key: Buffer, body: string): Buffer {
  return createHmac("sha256", key).update(body).digest();
}

/** Makes a token that proves who holds it: the payload, a dot, and a signature. The server doesn't store it. */
export function createToken(key: Buffer, payload: TokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(key, body).toString("base64url")}`;
}

/** Gives the payload of a token that was signed with this key and hasn't run out, or null for any other. */
export function readToken(key: Buffer, token: string, now: number): TokenPayload | null {
  const [body = "", signature = "", ...rest] = token.split(".");
  const expected = sign(key, body);
  const received = Buffer.from(signature, "base64url");
  if (rest.length > 0 || received.length !== expected.length || !timingSafeEqual(received, expected)) return null;

  // Only this server can have signed it, so the payload is one that it made.
  const payload = tokenPayloadSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
  return payload.expiresAt > now ? payload : null;
}
