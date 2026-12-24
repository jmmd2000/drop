import { expect, test } from "vitest";
import { ControlSealer } from "../crypto/controlChannel";
import { deriveSessionKeys } from "../crypto/sessionKeys";
import { createTransportPair } from "../testing/memoryTransports";
import { PeerChannel } from "./peerChannel";

const keys = await deriveSessionKeys(new Uint8Array(16).fill(7));

test("a capabilities message can name a path that this version doesn't know", async () => {
  const [peerSide, ownSide] = createTransportPair();
  const channel = new PeerChannel(ownSide, keys, "receiver");
  const message = { type: "capabilities", paths: ["relay", "carrier-pigeon"], extra: true };
  await peerSide.send(await new ControlSealer(keys.controlFromSender).seal(message));
  await expect(channel.expect("capabilities")).resolves.toEqual({ type: "capabilities", paths: ["relay", "carrier-pigeon"] });
});

test("an offer from the peer with an unsafe name is refused", async () => {
  const [peerSide, ownSide] = createTransportPair();
  const channel = new PeerChannel(ownSide, keys, "receiver");
  const message = { type: "offer", files: [{ name: "photo‮gpj.exe", size: 1, type: "" }] };
  await peerSide.send(await new ControlSealer(keys.controlFromSender).seal(message));
  await expect(channel.expect("offer")).rejects.toMatchObject({ code: "corrupt" });
});

test("a message of another type than the one due is refused", async () => {
  const [peerSide, ownSide] = createTransportPair();
  await new PeerChannel(peerSide, keys, "sender").send({ type: "accept" });
  await expect(new PeerChannel(ownSide, keys, "receiver").expect("offer")).rejects.toMatchObject({ code: "corrupt" });
});
