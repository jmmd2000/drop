import { createHmac, randomBytes } from "node:crypto";
import type { SettingsStore } from "../store/settingsStore";

const SIGNING_KEY_SETTING = "signing_key";

/** Gives this install's own secret key, and makes it the first time. */
export function loadSigningKey(settings: SettingsStore): Buffer {
  const stored = settings.read(SIGNING_KEY_SETTING);
  if (stored) return Buffer.from(stored, "base64url");
  const signingKey = randomBytes(32);
  settings.write(SIGNING_KEY_SETTING, signingKey.toString("base64url"));
  return signingKey;
}

/** Makes a separate key for each job from the one secret key. */
export function deriveKey(key: Buffer, label: string, extra: Buffer = Buffer.alloc(0)): Buffer {
  return createHmac("sha256", key).update(label).update(extra).digest();
}
