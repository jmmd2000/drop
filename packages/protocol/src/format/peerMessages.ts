import { z } from "./zod";

export const MAX_OFFERED_FILES = 50;
export const MAX_FILE_NAME_BYTES = 255;

/**
 * Control characters can act on a terminal, and direction overrides can make a name read as another one,
 * such as an .exe that looks like a .jpg.
 */
// eslint-disable-next-line no-control-regex -- control characters are what this looks for
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

const fileNameSchema = z
  .string()
  .min(1, "A file has no name")
  .refine(name => byteLength(name) <= MAX_FILE_NAME_BYTES, `A file name is over ${MAX_FILE_NAME_BYTES} bytes`)
  .refine(name => !UNSAFE_CHARACTERS.test(name), "A file name has characters that aren't allowed");

export const offeredFileSchema = z.object({
  name: fileNameSchema,
  size: z.number().int().min(0),
  /** The MIME type, or an empty string when it isn't known. */
  type: z.string().max(255),
});
export type OfferedFile = z.infer<typeof offeredFileSchema>;

const fileHashSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const offeredFilesSchema = z.array(offeredFileSchema).min(1, "There are no files").max(MAX_OFFERED_FILES, `There are more than ${MAX_OFFERED_FILES} files`);

/** Why a side ends a transfer before it's done. */
export const cancelReasonSchema = z.enum(["cancelled", "stalled", "saveFailed", "readFailed", "fileChanged", "corrupt"]);
export type CancelReason = z.infer<typeof cancelReasonSchema>;

/** What the two sides say to each other, encrypted. Each one is checked after it's decrypted. */
export const peerMessageSchema = z.discriminatedUnion("type", [
  /** The paths a side can use. It can name ones that the other side has never heard of. */
  z.object({ type: z.literal("capabilities"), paths: z.array(z.string().max(50)).max(20) }),
  /** The path the sender picked. */
  z.object({ type: z.literal("path"), path: z.literal("relay") }),
  z.object({ type: z.literal("offer"), files: offeredFilesSchema }),
  z.object({ type: z.literal("accept") }),
  z.object({ type: z.literal("decline") }),
  /** How many chunks the receiver has written, over the whole session. */
  z.object({ type: z.literal("acknowledge"), chunks: z.number().int().min(1) }),
  /** The sender has sent every chunk of a file. This is the file's SHA-256. */
  z.object({ type: z.literal("fileSent"), fileNumber: z.number().int().min(0), hash: fileHashSchema }),
  /** The receiver has the whole file, with this SHA-256. */
  z.object({ type: z.literal("fileReceived"), fileNumber: z.number().int().min(0), hash: fileHashSchema }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("cancel"), reason: cancelReasonSchema }),
]);
export type PeerMessage = z.infer<typeof peerMessageSchema>;

/** The messages of one type. */
export type PeerMessageOf<Type extends PeerMessage["type"]> = Extract<PeerMessage, { type: Type }>;
