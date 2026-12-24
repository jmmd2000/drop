import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export interface SignIn {
  siteURL: string;
  token: string;
}

function signInPath(): string {
  const configFolder = process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config");
  return path.join(configFolder, "drop", "sign-in.json");
}

function isSignIn(value: unknown): value is SignIn {
  return typeof value === "object" && value !== null && "siteURL" in value && typeof value.siteURL === "string" && "token" in value && typeof value.token === "string";
}

/** The site that this computer is signed in to, and its token. Null when it isn't signed in. */
export async function readSignIn(): Promise<SignIn | null> {
  const text = await readFile(signInPath(), "utf8").catch(() => null);
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (isSignIn(value)) return value;
  } catch {
    // A file that isn't JSON gets the same message as one with something else in it.
  }
  throw new Error(`${signInPath()} is damaged. Delete it, then sign in again.`);
}

/** Saves a sign-in in place of any other. Only this user can read it. */
export async function saveSignIn(signIn: SignIn): Promise<void> {
  const finalPath = signInPath();
  const newPath = `${finalPath}.new`;
  await mkdir(path.dirname(finalPath), { recursive: true, mode: 0o700 });
  // A file keeps the permissions it was made with, so an old one is removed first.
  await rm(newPath, { force: true });
  await writeFile(newPath, JSON.stringify(signIn), { mode: 0o600 });
  await rename(newPath, finalPath);
}

export async function removeSignIn(): Promise<void> {
  await rm(signInPath(), { force: true });
}
