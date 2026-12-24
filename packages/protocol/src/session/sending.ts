import { DropError } from "../format/errors";
import { offeredFilesSchema, type OfferedFile } from "../format/peerMessages";
import { meetAsSender } from "./meeting";
import type { PeerChannel } from "./peerChannel";
import type { Transport } from "./transport";

export interface SendOptions {
  transport: Transport;
  code: string;
  files: OfferedFile[];
}

/** Checks files before anyone is asked to join. Throws a `badOffer` that says what is wrong. */
export function checkFilesCanBeOffered(files: OfferedFile[]): void {
  const result = offeredFilesSchema.safeParse(files);
  if (!result.success) {
    throw new DropError("badOffer", result.error.issues[0]?.message ?? "These files can't be offered");
  }
}

async function offerFiles(channel: PeerChannel, files: OfferedFile[]): Promise<void> {
  await channel.send({ type: "offer", files });
  const answer = await channel.receive();
  if (answer.type === "decline") throw new DropError("declined", "The receiver declined the files");
  if (answer.type !== "accept") throw new DropError("corrupt", `A ${answer.type} message arrived when an answer was due`);
}

/** Meets the receiver and offers it the files. Always closes the transport. */
export async function sendFiles({ transport, code, files }: SendOptions): Promise<void> {
  try {
    checkFilesCanBeOffered(files);
    const channel = await meetAsSender(transport, code);
    await offerFiles(channel, files);
  } finally {
    transport.close();
  }
}
