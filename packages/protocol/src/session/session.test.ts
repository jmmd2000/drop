import { describe, expect, test } from "vitest";
import type { OfferedFile } from "../format/peerMessages";
import { createTransportPair } from "../testing/memoryTransports";
import { receiveFiles } from "./receiving";
import { sendFiles } from "./sending";

const CODE = "75-rib-security";
const files: OfferedFile[] = [
  { name: "photo.jpg", size: 1234, type: "image/jpeg" },
  { name: "notes.txt", size: 0, type: "text/plain" },
];

describe("an offer", () => {
  test("reaches the receiver, and the sender hears that it was accepted", async () => {
    const [senderSide, receiverSide] = createTransportPair();
    let offered: OfferedFile[] = [];
    const sending = sendFiles({ transport: senderSide, code: CODE, files });
    const receiving = receiveFiles({
      transport: receiverSide,
      code: CODE,
      decide: async offer => {
        offered = offer;
        return true;
      },
    });
    await expect(receiving).resolves.toBe(true);
    await expect(sending).resolves.toBeUndefined();
    expect(offered).toEqual(files);
  });

  test("that is declined ends the sender with that reason", async () => {
    const [senderSide, receiverSide] = createTransportPair();
    const sending = sendFiles({ transport: senderSide, code: CODE, files });
    const receiving = receiveFiles({ transport: receiverSide, code: CODE, decide: async () => false });
    await expect(sending).rejects.toMatchObject({ code: "declined" });
    await expect(receiving).resolves.toBe(false);
  });

  test("with a bad name never leaves the sender", async () => {
    const [senderSide] = createTransportPair();
    const sending = sendFiles({ transport: senderSide, code: CODE, files: [{ name: "a‮b", size: 1, type: "" }] });
    await expect(sending).rejects.toMatchObject({ code: "badOffer", message: expect.stringContaining("characters") });
  });
});

test("a side whose peer leaves hears that the connection was lost", async () => {
  const [senderSide, receiverSide] = createTransportPair();
  const sending = sendFiles({ transport: senderSide, code: CODE, files });
  receiverSide.close();
  await expect(sending).rejects.toMatchObject({ code: "connectionLost" });
});
