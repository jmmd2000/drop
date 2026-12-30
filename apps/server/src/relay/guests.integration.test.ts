import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

let app: TestApp;

beforeEach(async () => {
  app = await startTestApp();
});

afterEach(() => app.stop());

interface Guest {
  inviteID: string;
  token: string;
}

/** Makes an invite straight in the server, so a test can use values that the API doesn't allow. */
function inviteGuest({ maxSends = 3, days = 7, maxGiBPerSend = 1 } = {}): Guest {
  const secret = app.access.invites.create({ label: "Sam", maxSends, days, maxGiBPerSend });
  const invite = app.access.invites.findBySecret(secret);
  if (!invite) throw new Error("The invite is missing");
  return { inviteID: invite.id, token: app.access.invites.createToken(invite) };
}

function usedSends({ inviteID }: Guest): number | undefined {
  return app.access.invites.list().find(invite => invite.id === inviteID)?.usedSends;
}

/** Asks for a code as the guest. Resolves with the client and its room number, or the error code it got. */
async function claimAs(guest: Guest): Promise<{ client: TestClient; answer: string }> {
  const client = await TestClient.connect(app);
  client.sendClaim(guest.token);
  await expect.poll(() => client.messages.length).toBe(1);
  const [message] = client.messages;
  if (message?.type === "claimed") return { client, answer: message.roomNumber };
  return { client, answer: message?.type === "error" ? message.code : "nothing" };
}

async function join(roomNumber: string): Promise<TestClient> {
  const client = await TestClient.connect(app);
  client.join(roomNumber);
  await expect.poll(() => client.messages.length).toBe(1);
  return client;
}

async function startTransfer(guest: Guest): Promise<{ sender: TestClient; receiver: TestClient }> {
  const { client: sender, answer } = await claimAs(guest);
  const receiver = await join(answer);
  expect(receiver.messages).toEqual([{ type: "paired" }]);
  return { sender, receiver };
}

async function finish({ sender }: { sender: TestClient }): Promise<void> {
  sender.socket.close();
  await expect.poll(() => app.hub.counts.transfers).toBe(0);
}

describe("a guest's sends", () => {
  test("count when someone joins, until there are none left", async () => {
    const guest = inviteGuest({ maxSends: 2 });
    await finish(await startTransfer(guest));
    expect(usedSends(guest)).toBe(1);
    await finish(await startTransfer(guest));
    expect(usedSends(guest)).toBe(2);
    expect((await claimAs(guest)).answer).toBe("inviteUsedUp");
  });

  test("aren't used up by a code that nobody joins", async () => {
    const guest = inviteGuest({ maxSends: 1 });
    const { client } = await claimAs(guest);
    client.socket.close();
    await expect.poll(() => app.hub.counts.waiting).toBe(0);
    expect(usedSends(guest)).toBe(0);
    expect((await claimAs(guest)).answer).toMatch(/^\d+$/);
  });

  test("can't be claimed twice at once, even in a race for the last one", async () => {
    const guest = inviteGuest({ maxSends: 1 });
    const claims = await Promise.all([claimAs(guest), claimAs(guest)]);
    const answers = claims.map(claim => claim.answer);
    expect(answers.filter(answer => answer === "inviteInUse")).toHaveLength(1);
    expect(answers.filter(answer => /^\d+$/.test(answer))).toHaveLength(1);
  });

  test("don't count, and both sides are refused, when the count can't be saved", async () => {
    const guest = inviteGuest();
    const { client: sender, answer } = await claimAs(guest);
    const failure = vi.spyOn(app.access.invites, "useSend").mockImplementation(() => {
      throw new Error("disk full");
    });
    const receiver = await join(answer);
    failure.mockRestore();
    expect(receiver.messages).toEqual([{ type: "error", code: "busy" }]);
    await expect.poll(() => sender.messages.at(-1)).toEqual({ type: "error", code: "busy" });
    expect(app.hub.counts).toMatchObject({ waiting: 0, transfers: 0 });
    expect(usedSends(guest)).toBe(0);
  });
});

test("a guest has one transfer running at a time, and the next code works once it's over", async () => {
  const guest = inviteGuest();
  const running = await startTransfer(guest);
  const { client: nextSender, answer: nextRoom } = await claimAs(guest);
  expect((await join(nextRoom)).messages).toEqual([{ type: "error", code: "busy" }]);
  expect(usedSends(guest)).toBe(1);

  await finish(running);
  expect((await join(nextRoom)).messages).toEqual([{ type: "paired" }]);
  expect(nextSender.isClosed).toBe(false);
});

test("a guest can't move more than the invite allows in one send", async () => {
  const oneMebibyte = 1 / 1024;
  const { sender, receiver } = await startTransfer(inviteGuest({ maxGiBPerSend: oneMebibyte }));
  for (let sent = 0; sent < 17; sent++) {
    sender.socket.send(Buffer.alloc(64_000));
  }
  await expect.poll(() => sender.isClosed && receiver.isClosed).toBe(true);
  expect(receiver.binaryMessages).toHaveLength(16);
  expect(sender.messages.at(-1)).toEqual({ type: "error", code: "transferTooBig" });
});

test("a running transfer ends when the invite runs out, and only the guest hears why", async () => {
  const halfASecond = 0.5 / 86_400;
  const { sender, receiver } = await startTransfer(inviteGuest({ days: halfASecond }));
  await expect.poll(() => sender.isClosed && receiver.isClosed, { timeout: 2000 }).toBe(true);
  expect(sender.messages.at(-1)).toEqual({ type: "error", code: "inviteExpired" });
  expect(receiver.messages.at(-1)).toEqual({ type: "peerLeft" });
});

test("an invite with a long life doesn't end its transfer at once", async () => {
  const { sender } = await startTransfer(inviteGuest({ days: 90 }));
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(sender.isClosed).toBe(false);
});

describe("revoking an invite", () => {
  function revoke({ inviteID }: Guest, token = app.ownerToken): Promise<Response> {
    return fetch(`http://localhost:${app.port}/api/invites/${inviteID}`, { method: "DELETE", headers: { origin: "http://localhost", authorization: `Bearer ${token}` } });
  }

  test("ends the guest's waiting code and transfer at once, and leaves everyone else alone", async () => {
    const guest = inviteGuest();
    const other = inviteGuest();
    const otherTransfer = await startTransfer(other);
    const { sender, receiver } = await startTransfer(guest);
    const { client: waiting } = await claimAs(guest);

    expect((await revoke(guest)).status).toBe(204);
    await expect.poll(() => waiting.isClosed && sender.isClosed && receiver.isClosed).toBe(true);
    expect(waiting.messages.at(-1)).toEqual({ type: "error", code: "inviteRevoked" });
    expect(sender.messages.at(-1)).toEqual({ type: "error", code: "inviteRevoked" });
    expect(receiver.messages.at(-1)).toEqual({ type: "peerLeft" });
    expect((await claimAs(guest)).answer).toBe("inviteRevoked");
    expect(otherTransfer.sender.isClosed).toBe(false);
    expect((await revoke(guest)).status).toBe(404);
  });

  test("is only for the owner", async () => {
    const guest = inviteGuest();
    expect((await revoke(guest, guest.token)).status).toBe(401);
    expect((await revoke(guest, "")).status).toBe(401);
    expect((await claimAs(guest)).answer).toMatch(/^\d+$/);
  });

  test("lasts through a restart", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "drop-data-"));
    const settings = { DATABASE_PATH: path.join(folder, "drop.sqlite") };
    await app.stop();
    app = await startTestApp(settings);
    const revoked = inviteGuest();
    const active = inviteGuest();
    await revoke(revoked);
    await app.stop();

    app = await startTestApp(settings);
    expect((await claimAs(revoked)).answer).toBe("inviteRevoked");
    expect((await claimAs(active)).answer).toMatch(/^\d+$/);
    await app.stop();
    await rm(folder, { recursive: true });
    app = await startTestApp();
  });
});

test("a guest can't ask for files, and uses up no send by trying", async () => {
  const guest = inviteGuest();
  const client = await TestClient.connect(app);
  client.sendClaim(guest.token, "receiver");
  await expect.poll(() => client.messages).toEqual([{ type: "error", code: "ownerOnly" }]);
  expect(usedSends(guest)).toBe(0);
});
