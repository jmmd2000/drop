import type { OfferedFile } from "../format/peerMessages";
import type { FileSource } from "./files";
import { handshakeAsReceiver, handshakeAsSender } from "./handshake";
import { PeerChannel } from "./peerChannel";
import type { Transport } from "./transport";

/** The paths this version can use. */
const SUPPORTED_PATHS = ["relay"];

/** What both sides have once they have met: a way to talk, and an offer that a person can answer. */
export interface Meeting {
  channel: PeerChannel;
  files: OfferedFile[];
}

/** Runs the handshake as the side that has the files, picks the path that the files take, and offers them. */
export async function meetAsSender(transport: Transport, code: string, sources: FileSource[]): Promise<Meeting> {
  const channel = new PeerChannel(transport, await handshakeAsSender(transport, code), "sender");
  await channel.send({ type: "capabilities", paths: SUPPORTED_PATHS });
  await channel.expect("capabilities");
  // The relay is the only path so far, and every receiver has it.
  await channel.send({ type: "path", path: "relay" });

  const files = sources.map(({ name, size, type }) => ({ name, size, type }));
  await channel.send({ type: "offer", files });
  return { channel, files };
}

/** Runs the handshake as the side that wants the files, follows the sender's choice of path, and gets the offer. */
export async function meetAsReceiver(transport: Transport, code: string): Promise<Meeting> {
  const channel = new PeerChannel(transport, await handshakeAsReceiver(transport, code), "receiver");
  await channel.send({ type: "capabilities", paths: SUPPORTED_PATHS });
  await channel.expect("capabilities");
  await channel.expect("path");
  const { files } = await channel.expect("offer");
  return { channel, files };
}
