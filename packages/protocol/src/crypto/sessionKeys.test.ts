import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { expect, test } from "vitest";
import { deriveSessionKeyBytes } from "./sessionKeys";

test("each session key comes from the shared key with its own label", () => {
  const ke = crypto.getRandomValues(new Uint8Array(16));
  const keys = deriveSessionKeyBytes(ke);
  const fromLabel = (label: string) => hkdf(sha256, ke, new Uint8Array(0), utf8ToBytes(label), 32);

  expect(keys.controlFromSender).toEqual(fromLabel("drop/1/control/sender"));
  expect(keys.controlFromReceiver).toEqual(fromLabel("drop/1/control/receiver"));
  expect(keys.data).toEqual(fromLabel("drop/1/data"));
  expect(keys.controlFromSender).not.toEqual(keys.controlFromReceiver);
});
