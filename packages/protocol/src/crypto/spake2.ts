import { p256 } from "@noble/curves/nist.js";
import { bytesToNumberBE, concatBytes, equalBytes, numberToBytesBE, numberToBytesLE } from "@noble/curves/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { parseCode } from "../format/code";
import { DropError } from "../format/errors";

type Point = typeof p256.Point.BASE;

export type Spake2Role = "A" | "B";

export interface Spake2Identities {
  idA: Uint8Array;
  idB: Uint8Array;
}

export interface Spake2Result {
  /** The shared key that both sides get only when their codes match */
  ke: Uint8Array;
  /** The confirmation A sends */
  macA: Uint8Array;
  /** The confirmation B sends */
  macB: Uint8Array;
}

const ORDER = p256.Point.Fn.ORDER;
const EMPTY = new Uint8Array(0);
const W_SALT = utf8ToBytes("drop/1/w");

// the M and N points for P-256 from RFC 9382
const M_POINT = p256.Point.fromHex("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f");
const N_POINT = p256.Point.fromHex("03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49");

/**
 * Turns a code into the number w that both sides blind their values with.
 * Throws if the code is not valid. Any spelling of the same code gives the same w.
 */
export function deriveW(code: string): bigint {
  const parsed = parseCode(code);
  if (!parsed.ok) throw new Error("The code is not valid");

  // 40 bytes is 8 more than the order needs, so the remainder below favours no value.
  const output = hkdf(sha256, utf8ToBytes(parsed.code), W_SALT, EMPTY, 40);
  return bytesToNumberBE(output) % ORDER;
}

/** A new secret number for one exchange, from 1 to the order minus 1. */
export function randomScalar(): bigint {
  return bytesToNumberBE(p256.utils.randomSecretKey());
}

function blindingPoint(role: Spake2Role): Point {
  return role === "A" ? M_POINT : N_POINT;
}

function otherRole(role: Spake2Role): Spake2Role {
  return role === "A" ? "B" : "A";
}

/** scalar * P + w*M (for A, or w*N for B) */
export function computePublicValue(role: Spake2Role, scalar: bigint, w: bigint): Uint8Array {
  const point = p256.Point.BASE.multiply(scalar).add(blindingPoint(role).multiply(w));
  return point.toBytes(false);
}

function parsePeerValue(bytes: Uint8Array): Point {
  if (bytes.length !== 65 || bytes[0] !== 0x04) {
    throw new DropError("corrupt", "The peer's value is not an uncompressed point");
  }
  try {
    return p256.Point.fromBytes(bytes);
  } catch (error) {
    throw new DropError("corrupt", "The peer's value is not on the curve", { cause: error });
  }
}

function lengthPrefixed(bytes: Uint8Array): Uint8Array {
  return concatBytes(numberToBytesLE(bytes.length, 8), bytes);
}

/**
 * Finishes the exchange on one side, from this side's secret scalar and the value the peer sent.
 * Throws if the peer's value is not a usable point.
 */
export function completeExchange(role: Spake2Role, scalar: bigint, w: bigint, peerValue: Uint8Array, identities: Spake2Identities, aad: Uint8Array): Spake2Result {
  const peerPoint = parsePeerValue(peerValue);
  const unblinded = peerPoint.subtract(blindingPoint(otherRole(role)).multiply(w));
  if (unblinded.is0()) throw new DropError("corrupt", "The peer's value cancels out to nothing");
  const sharedPoint = unblinded.multiply(scalar);

  const ownValue = computePublicValue(role, scalar, w);
  const valueA = role === "A" ? ownValue : peerValue;
  const valueB = role === "A" ? peerValue : ownValue;
  const transcript = concatBytes(
    lengthPrefixed(identities.idA),
    lengthPrefixed(identities.idB),
    lengthPrefixed(valueA),
    lengthPrefixed(valueB),
    lengthPrefixed(sharedPoint.toBytes(false)),
    lengthPrefixed(numberToBytesBE(w, 32))
  );

  const transcriptHash = sha256(transcript);
  const ke = transcriptHash.slice(0, 16);
  const ka = transcriptHash.slice(16);

  const confirmationKeys = hkdf(sha256, ka, EMPTY, concatBytes(utf8ToBytes("ConfirmationKeys"), aad), 32);
  const kcA = confirmationKeys.slice(0, 16);
  const kcB = confirmationKeys.slice(16);

  return {
    ke,
    macA: hmac(sha256, kcA, transcript),
    macB: hmac(sha256, kcB, transcript),
  };
}

/** Compares two confirmations in constant time, so the time it takes shows nothing about where they differ. */
export function macsMatch(expected: Uint8Array, received: Uint8Array): boolean {
  return equalBytes(expected, received);
}
