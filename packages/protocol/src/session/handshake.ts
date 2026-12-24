import { utf8ToBytes } from "@noble/hashes/utils.js";
import { deriveSessionKeys, type SessionKeys } from "../crypto/sessionKeys";
import { completeExchange, computePublicValue, deriveW, macsMatch, randomScalar } from "../crypto/spake2";
import { DropError } from "../format/errors";
import { decodeFrame, encodeConfirmationFrame, encodePublicValueFrame, encodeWrongCodeFrame, type Frame } from "../format/frames";
import { cancelledByPeer } from "./cancelling";
import type { Transport } from "./transport";

const IDENTITIES = { idA: utf8ToBytes("drop/1/sender"), idB: utf8ToBytes("drop/1/receiver") };
const CONFIRMATION_AAD = utf8ToBytes("drop/1");

async function receiveFrame(transport: Transport): Promise<Frame> {
  const frame = decodeFrame(await transport.receive());
  if (frame.type === "cancelled") throw cancelledByPeer("cancelled");
  return frame;
}

function unexpectedFrame(frame: Frame): DropError {
  return new DropError("corrupt", `A ${frame.type} frame arrived at the wrong point in the handshake`);
}

async function receivePublicValue(transport: Transport): Promise<Uint8Array> {
  const frame = await receiveFrame(transport);
  if (frame.type !== "publicValue") throw unexpectedFrame(frame);
  return frame.value;
}

/** Runs the sender's side of the key exchange, and checks that both sides have the same code. */
export async function handshakeAsSender(transport: Transport, code: string): Promise<SessionKeys> {
  const w = deriveW(code);
  const scalar = randomScalar();
  await transport.send(encodePublicValueFrame(computePublicValue("A", scalar, w)));

  const result = completeExchange("A", scalar, w, await receivePublicValue(transport), IDENTITIES, CONFIRMATION_AAD);
  const frame = await receiveFrame(transport);
  if (frame.type !== "confirmation") throw unexpectedFrame(frame);
  if (!macsMatch(result.macB, frame.mac)) {
    // The receiver can't tell that the codes differ until this side says so.
    await transport.send(encodeWrongCodeFrame());
    throw new DropError("wrongCode", "The receiver has a different code");
  }

  await transport.send(encodeConfirmationFrame(result.macA));
  return deriveSessionKeys(result.ke);
}

/** Runs the receiver's side of the key exchange, and checks that both sides have the same code. */
export async function handshakeAsReceiver(transport: Transport, code: string): Promise<SessionKeys> {
  const w = deriveW(code);
  const scalar = randomScalar();
  const result = completeExchange("B", scalar, w, await receivePublicValue(transport), IDENTITIES, CONFIRMATION_AAD);
  await transport.send(encodePublicValueFrame(computePublicValue("B", scalar, w)));
  await transport.send(encodeConfirmationFrame(result.macB));

  const frame = await receiveFrame(transport);
  if (frame.type === "wrongCode") throw new DropError("wrongCode", "The sender has a different code");
  if (frame.type !== "confirmation") throw unexpectedFrame(frame);
  if (!macsMatch(result.macA, frame.mac)) throw new DropError("wrongCode", "The sender has a different code");
  return deriveSessionKeys(result.ke);
}
