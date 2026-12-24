import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { expect, test } from "vitest";
import { splitIntoChunks } from "../format/chunks";
import { ControlSealer } from "./controlChannel";
import { FileSealer } from "./fileChunks";
import vectors from "./fixtures/vectors.json";
import { deriveSessionKeyBytes, deriveSessionKeys } from "./sessionKeys";
import { completeExchange, computePublicValue, deriveW } from "./spake2";

// packages/protocol/scripts/generate_vectors.py makes the fixture, with no code shared with this package.

const { exchange } = vectors;
const w = deriveW(vectors.code);
const x = BigInt(`0x${exchange.x}`);
const y = BigInt(`0x${exchange.y}`);

async function* contentOf(size: number): AsyncGenerator<Uint8Array> {
  yield Uint8Array.from({ length: size }, (_, index) => index % 251);
}

test("a code gives the same w", () => {
  expect(w.toString(16).padStart(64, "0")).toBe(vectors.w);
});

test("an exchange gives the same values on both sides", () => {
  const identities = { idA: utf8ToBytes(exchange.idA), idB: utf8ToBytes(exchange.idB) };
  const aad = utf8ToBytes(exchange.aad);
  const valueA = computePublicValue("A", x, w);
  const valueB = computePublicValue("B", y, w);
  expect(bytesToHex(valueA)).toBe(exchange.valueA);
  expect(bytesToHex(valueB)).toBe(exchange.valueB);

  for (const result of [completeExchange("A", x, w, valueB, identities, aad), completeExchange("B", y, w, valueA, identities, aad)]) {
    expect(bytesToHex(result.ke)).toBe(exchange.ke);
    expect(bytesToHex(result.macA)).toBe(exchange.macA);
    expect(bytesToHex(result.macB)).toBe(exchange.macB);
  }
});

test("the shared key gives the same session keys", () => {
  const keys = deriveSessionKeyBytes(hexToBytes(exchange.ke));
  expect(bytesToHex(keys.controlFromSender)).toBe(vectors.sessionKeys.controlFromSender);
  expect(bytesToHex(keys.controlFromReceiver)).toBe(vectors.sessionKeys.controlFromReceiver);
  expect(bytesToHex(keys.data)).toBe(vectors.sessionKeys.data);
});

test("control messages encrypt to the same frames", async () => {
  const keys = await deriveSessionKeys(hexToBytes(exchange.ke));
  const sealer = new ControlSealer<unknown>(keys.controlFromSender);
  for (const message of vectors.controlMessages) {
    expect(bytesToHex(await sealer.seal(JSON.parse(message.json)))).toBe(message.frame);
  }
});

test.each(vectors.files)("a file of $size bytes encrypts to the same frames", async file => {
  const keys = await deriveSessionKeys(hexToBytes(exchange.ke));
  const sealer = new FileSealer(keys.data, file.fileNumber, file.size);
  const frameHashes: string[] = [];
  for await (const chunk of splitIntoChunks(contentOf(file.size))) {
    const frameHash = await crypto.subtle.digest("SHA-256", await sealer.seal(chunk));
    frameHashes.push(bytesToHex(new Uint8Array(frameHash)));
  }
  expect(frameHashes).toEqual(file.frameHashes);
  expect(sealer.finish()).toBe(file.sha256);
});
