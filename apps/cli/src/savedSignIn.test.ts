import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readSignIn, removeSignIn, saveSignIn } from "./savedSignIn";

let folder: string;
let filePath: string;
const signIn = { siteURL: "https://drop.example.com", token: "secret" };

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-config-"));
  filePath = path.join(folder, "drop", "sign-in.json");
  vi.stubEnv("XDG_CONFIG_HOME", folder);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true });
});

test("a sign-in is there until it's removed", async () => {
  await expect(readSignIn()).resolves.toBeNull();
  await saveSignIn({ ...signIn, token: "older" });
  await saveSignIn(signIn);
  await expect(readSignIn()).resolves.toEqual(signIn);
  await removeSignIn();
  await expect(readSignIn()).resolves.toBeNull();
});

// Windows has no such permissions. A home folder there is private to its user.
test.skipIf(process.platform === "win32")("only this user can read the file", async () => {
  await saveSignIn(signIn);
  expect((await stat(filePath)).mode & 0o777).toBe(0o600);
  expect((await stat(path.dirname(filePath))).mode & 0o777).toBe(0o700);
});

test.each(["", "not json", "{}"])("a damaged file says so: %j", async text => {
  await saveSignIn(signIn);
  await writeFile(filePath, text);
  await expect(readSignIn()).rejects.toThrow(/damaged/);
});
