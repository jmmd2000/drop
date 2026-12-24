import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../store/database";
import { InviteStore } from "../store/inviteStore";
import { Invites } from "./invites";

const ONE_DAY_MS = 86_400_000;
const request = { label: "Sam", maxSends: 3, days: 7, maxGiBPerSend: 5 };
let invites: Invites;

beforeEach(() => {
  vi.useFakeTimers();
  invites = new Invites(new InviteStore(openDatabase(":memory:")), randomBytes(32));
});

afterEach(() => vi.useRealTimers());

test("an invite is found by its secret, and by no other", () => {
  const secret = invites.create(request);
  expect(invites.findBySecret(secret)).toMatchObject({ label: "Sam", maxSends: 3, usedSends: 0, maxBytesPerSend: 5 * 1024 ** 3, expiresAt: Date.now() + 7 * ONE_DAY_MS });
  expect(invites.findBySecret(`${secret}x`)).toBeNull();
});

test("the list has the newest first, and never the secret or its hash", () => {
  invites.create(request);
  vi.advanceTimersByTime(1000);
  invites.create({ ...request, label: "Alex" });
  const list = invites.list();
  expect(list.map(invite => invite.label)).toEqual(["Alex", "Sam"]);
  expect(Object.keys(list[0] ?? {}).sort()).toEqual(["expiresAt", "id", "label", "maxBytesPerSend", "maxSends", "state", "usedSends"]);
});

describe("a guest's token", () => {
  function createGuestToken(): string {
    const invite = invites.findBySecret(invites.create(request));
    if (!invite) throw new Error("The invite is missing");
    return invites.createToken(invite);
  }

  test("finds its invite until the invite runs out", () => {
    const token = createGuestToken();
    vi.advanceTimersByTime(7 * ONE_DAY_MS - 1);
    expect(invites.findByToken(token)?.label).toBe("Sam");
    vi.advanceTimersByTime(1);
    expect(invites.findByToken(token)).toBeNull();
  });

  test("doesn't work when it's made up", () => {
    const [body = ""] = createGuestToken().split(".");
    expect(invites.findByToken(`${body}.made-up`)).toBeNull();
  });
});

test("an invite is removed 30 days after it ends", () => {
  invites.create(request);
  vi.advanceTimersByTime(37 * ONE_DAY_MS);
  invites.removeOld();
  expect(invites.list().map(invite => invite.state)).toEqual(["expired"]);
  vi.advanceTimersByTime(1);
  invites.removeOld();
  expect(invites.list()).toEqual([]);
});
