import { hexToBytes } from "@noble/hashes/utils.js";
import { expect, test } from "vitest";
import { encodeConfirmationFrame, encodePublicValueFrame } from "../format/frames";
import { createTransportPair } from "../testing/memoryTransports";
import { handshakeAsReceiver, handshakeAsSender } from "./handshake";

const CODE = "75-rib-security";

test("both sides get the same keys from the same code", async () => {
  const [senderSide, receiverSide] = createTransportPair();
  const [senderKeys, receiverKeys] = await Promise.all([handshakeAsSender(senderSide, CODE), handshakeAsReceiver(receiverSide, CODE)]);

  const algorithm = { name: "AES-GCM", iv: new Uint8Array(12) };
  for (const name of ["controlFromSender", "controlFromReceiver", "data"] as const) {
    const encrypted = await crypto.subtle.encrypt(algorithm, senderKeys[name], Uint8Array.of(1, 2, 3));
    const decrypted = await crypto.subtle.decrypt(algorithm, receiverKeys[name], encrypted);
    expect(new Uint8Array(decrypted)).toEqual(Uint8Array.of(1, 2, 3));
  }
});

test("both sides hear that the code is wrong", async () => {
  const [senderSide, receiverSide] = createTransportPair();
  const results = await Promise.allSettled([handshakeAsSender(senderSide, CODE), handshakeAsReceiver(receiverSide, "75-rib-season")]);
  expect(results).toMatchObject([
    { status: "rejected", reason: { code: "wrongCode" } },
    { status: "rejected", reason: { code: "wrongCode" } },
  ]);
});

test("a receiver refuses a sender that never proves it has the code", async () => {
  const [attackerSide, receiverSide] = createTransportPair();
  const receiver = handshakeAsReceiver(receiverSide, CODE);
  // Any valid point does here. This one is the curve's own base point.
  const basePoint = "046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5";
  await attackerSide.send(encodePublicValueFrame(hexToBytes(basePoint)));
  await attackerSide.send(encodeConfirmationFrame(new Uint8Array(32)));
  await expect(receiver).rejects.toMatchObject({ code: "wrongCode" });
});

test("a frame at the wrong point ends the handshake", async () => {
  const [peerSide, senderSide] = createTransportPair();
  const sender = handshakeAsSender(senderSide, CODE);
  await peerSide.send(encodeConfirmationFrame(new Uint8Array(32)));
  await expect(sender).rejects.toMatchObject({ code: "corrupt" });
});
