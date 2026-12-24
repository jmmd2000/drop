import { handshakeAsReceiver, handshakeAsSender } from "./handshake";
import { PeerChannel } from "./peerChannel";
import type { Transport } from "./transport";

/** The paths this version can use. */
const SUPPORTED_PATHS = ["relay"];

/** Runs the handshake as the side that has the files, then picks the path that the files take. */
export async function meetAsSender(transport: Transport, code: string): Promise<PeerChannel> {
  const channel = new PeerChannel(transport, await handshakeAsSender(transport, code), "sender");
  await channel.send({ type: "capabilities", paths: SUPPORTED_PATHS });
  await channel.expect("capabilities");
  // The relay is the only path so far, and every receiver has it.
  await channel.send({ type: "path", path: "relay" });
  return channel;
}

/** Runs the handshake as the side that wants the files, then follows the sender's choice of path. */
export async function meetAsReceiver(transport: Transport, code: string): Promise<PeerChannel> {
  const channel = new PeerChannel(transport, await handshakeAsReceiver(transport, code), "receiver");
  await channel.send({ type: "capabilities", paths: SUPPORTED_PATHS });
  await channel.expect("capabilities");
  await channel.expect("path");
  return channel;
}
