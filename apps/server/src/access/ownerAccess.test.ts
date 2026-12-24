import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../store/database";
import { SettingsStore } from "../store/settingsStore";
import { OwnerAccess } from "./ownerAccess";
import { loadSigningKey } from "./signingKey";

const PASSWORD = "correct horse battery";
let settings: SettingsStore;
let owner: OwnerAccess;

function createOwner(password: string, ownSettings = settings): Promise<OwnerAccess> {
  return OwnerAccess.create(password, loadSigningKey(ownSettings), ownSettings);
}

beforeEach(async () => {
  settings = new SettingsStore(openDatabase(":memory:"));
  owner = await createOwner(PASSWORD);
});

afterEach(() => vi.useRealTimers());

test("knows the password from any other", async () => {
  await expect(owner.isPassword(PASSWORD)).resolves.toBe(true);
  await expect(owner.isPassword(`${PASSWORD} `)).resolves.toBe(false);
});

describe("a token", () => {
  test("works until it runs out", () => {
    vi.useFakeTimers();
    const token = owner.createToken(1000);
    expect(owner.isOwnerToken(token)).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(owner.isOwnerToken(token)).toBe(false);
  });

  test("survives a restart, and ends when the password changes", async () => {
    const token = owner.createToken(60_000);
    const restarted = await createOwner(PASSWORD);
    expect(restarted.isOwnerToken(token)).toBe(true);
    const changed = await createOwner("a different password");
    expect(changed.isOwnerToken(token)).toBe(false);
  });

  test("ends with every other one, also after a restart, and a new one works", async () => {
    const token = owner.createToken(60_000);
    owner.endEverySignIn();
    expect(owner.isOwnerToken(token)).toBe(false);
    const newToken = owner.createToken(60_000);
    const restarted = await createOwner(PASSWORD);
    expect(restarted.isOwnerToken(token)).toBe(false);
    expect(restarted.isOwnerToken(newToken)).toBe(true);
  });

  test("from another install doesn't work, even with the same password", async () => {
    const other = await createOwner(PASSWORD, new SettingsStore(openDatabase(":memory:")));
    expect(owner.isOwnerToken(other.createToken(60_000))).toBe(false);
  });

  test("that is changed or made up doesn't work", () => {
    const [body = "", signature = ""] = owner.createToken(60_000).split(".");
    const longerBody = Buffer.from(JSON.stringify({ kind: "owner", expiresAt: Number.MAX_SAFE_INTEGER })).toString("base64url");
    for (const token of [undefined, "", ".", "nonsense", `${longerBody}.${signature}`, `${body}.`, `${body}.${signature}.x`]) {
      expect(owner.isOwnerToken(token)).toBe(false);
    }
  });
});
