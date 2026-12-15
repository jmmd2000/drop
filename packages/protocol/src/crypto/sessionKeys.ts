import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

export interface SessionKeyBytes {
  controlFromSender: Uint8Array<ArrayBuffer>;
  controlFromReceiver: Uint8Array<ArrayBuffer>;
  data: Uint8Array<ArrayBuffer>;
}

export interface SessionKeys {
  controlFromSender: CryptoKey;
  controlFromReceiver: CryptoKey;
  data: CryptoKey;
}

const EMPTY = new Uint8Array(0);

function deriveKeyBytes(ke: Uint8Array, label: string): Uint8Array<ArrayBuffer> {
  return hkdf(sha256, ke, EMPTY, utf8ToBytes(label), 32);
}

/** The raw bytes of each session key made with the shared key Ke and a label per job */
export function deriveSessionKeyBytes(ke: Uint8Array): SessionKeyBytes {
  return {
    controlFromSender: deriveKeyBytes(ke, "drop/1/control/sender"),
    controlFromReceiver: deriveKeyBytes(ke, "drop/1/control/receiver"),
    data: deriveKeyBytes(ke, "drop/1/data"),
  };
}

function importAesKey(bytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** The session keys, ready for AES-GCM. */
export async function deriveSessionKeys(ke: Uint8Array): Promise<SessionKeys> {
  const bytes = deriveSessionKeyBytes(ke);
  return {
    controlFromSender: await importAesKey(bytes.controlFromSender),
    controlFromReceiver: await importAesKey(bytes.controlFromReceiver),
    data: await importAesKey(bytes.data),
  };
}
