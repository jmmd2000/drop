import { isValidRoomNumber } from "./code";
import { z } from "./zod";

/** Goes up when a change would break an older client. A client and a server must have the same one. */
export const PROTOCOL_VERSION = 1;

/** The only field that every version of every client message has, so an old or new client can be told to upgrade. */
export const clientVersionSchema = z.object({ version: z.number().int() });

/** What a client will do with the files once it has met the other side. */
export const transferRoleSchema = z.enum(["sender", "receiver"]);
export type TransferRole = z.infer<typeof transferRoleSchema>;

/** The first message a client sends, as JSON text. A client from before roles leaves the role out. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  /** Asks for a room number to share. Only the owner can claim one as the receiver, to ask for files. The command line proves who it is with a token, and a browser with its cookie. */
  z.object({ type: z.literal("claim"), version: z.literal(PROTOCOL_VERSION), token: z.string().max(2000).optional(), role: transferRoleSchema.default("sender") }),
  /** Joins the client that is waiting on a room number. */
  z.object({ type: z.literal("join"), version: z.literal(PROTOCOL_VERSION), roomNumber: z.string().refine(isValidRoomNumber), role: transferRoleSchema.default("receiver") }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

/** How a transfer ended, as the client that made the code saw it. */
export const transferOutcomeSchema = z.enum(["finished", "cancelled", "declined", "connectionLost", "wrongCode", "failed"]);
export type TransferOutcome = z.infer<typeof transferOutcomeSchema>;

/** The last message from the client that made the code. The server can't read what the two sides say, so it can't tell how a transfer ended. */
export const reportSchema = z.object({ type: z.literal("report"), outcome: transferOutcomeSchema });
export type Report = z.infer<typeof reportSchema>;

export const serverErrorCodeSchema = z.enum([
  /** The client sent something the server doesn't accept, or nothing in time. */
  "protocolError",
  "upgradeRequired",
  /** Only someone who is signed in can start a transfer. */
  "signInRequired",
  /** Only the owner can ask for files. */
  "ownerOnly",
  /** The guest's invite can't be used any more. */
  "inviteUsedUp",
  "inviteExpired",
  "inviteRevoked",
  /** The guest already has a code that is waiting. */
  "inviteInUse",
  /** The owner has ended every sign-in, and this was one of them. */
  "signedOut",
  /** Nobody is waiting on that room number. */
  "notFound",
  /** Both sides want to send, or both want to receive. The room is left as it was, so its code still works. */
  "sameRole",
  /** Nobody joined in time. */
  "expired",
  /** Every room or every transfer slot is taken. */
  "busy",
  /** This client, or everyone together, has tried too often. */
  "rateLimited",
  /** Nothing has moved between the two sides for too long. */
  "transferIdle",
  "transferTooLong",
  "transferTooBig",
  /** The server moves only so much in a day, for one address and for everyone together. */
  "dailyLimitReached",
  /** The host has stopped new transfers for now. */
  "paused",
  "serverStopping",
]);
export type ServerErrorCode = z.infer<typeof serverErrorCodeSchema>;

/** What the server says to a client, as JSON text. */
export const serverMessageSchema = z.discriminatedUnion("type", [
  /** A length of time, because the client's clock can be wrong. */
  z.object({ type: z.literal("claimed"), roomNumber: z.string().refine(isValidRoomNumber), expiresInMs: z.number() }),
  z.object({ type: z.literal("paired") }),
  z.object({ type: z.literal("peerLeft") }),
  z.object({ type: z.literal("error"), code: serverErrorCodeSchema }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
