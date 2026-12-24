import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { SettingsStore } from "../store/settingsStore";
import { createToken, readToken } from "./tokens";
import { WorkQueue } from "./workQueue";

const SCRYPT_COST = 65_536;
const SCRYPT_BLOCK_SIZE = 8;
/** What one check uses. Node refuses to use this much unless it's told that it may. */
const SCRYPT_MEMORY_BYTES = 128 * SCRYPT_COST * SCRYPT_BLOCK_SIZE;
const HASH_BYTES = 32;

/** Each check uses about 64 MiB, so a flood of sign-ins could otherwise use up the server's memory. */
const MAX_RUNNING_CHECKS = 2;
const MAX_WAITING_CHECKS = 20;

const SIGNING_KEY_SETTING = "signing_key";
const SIGN_IN_ROUND_SETTING = "sign_in_round";

/** A slow hash, so that a password can't be found by trying many of them quickly. */
function hashPassword(password: string, salt: Buffer): Promise<Buffer> {
  const options = { cost: SCRYPT_COST, blockSize: SCRYPT_BLOCK_SIZE, maxmem: SCRYPT_MEMORY_BYTES * 2 };
  return new Promise((resolve, reject) => {
    scrypt(password, salt, HASH_BYTES, options, (error, hash) => (error ? reject(error) : resolve(hash)));
  });
}

/** Gives this install's own secret key, and makes it the first time. */
function loadSigningKey(settings: SettingsStore): Buffer {
  const stored = settings.read(SIGNING_KEY_SETTING);
  if (stored) return Buffer.from(stored, "base64url");
  const signingKey = randomBytes(32);
  settings.write(SIGNING_KEY_SETTING, signingKey.toString("base64url"));
  return signingKey;
}

function deriveKey(key: Buffer, label: string, extra: Buffer = Buffer.alloc(0)): Buffer {
  return createHmac("sha256", key).update(label).update(extra).digest();
}

/** Checks the owner's password, and makes and checks the tokens that keep the owner signed in. */
export class OwnerAccess {
  private readonly salt: Buffer;
  private readonly passwordHash: Buffer;
  private readonly signingKey: Buffer;
  private readonly settings: SettingsStore;
  private readonly checks = new WorkQueue(MAX_RUNNING_CHECKS, MAX_WAITING_CHECKS);

  private tokenKey: Buffer;

  private constructor(salt: Buffer, passwordHash: Buffer, signingKey: Buffer, settings: SettingsStore) {
    this.salt = salt;
    this.passwordHash = passwordHash;
    this.signingKey = signingKey;
    this.settings = settings;
    this.tokenKey = this.deriveTokenKey();
  }

  static async create(password: string, settings: SettingsStore): Promise<OwnerAccess> {
    const signingKey = loadSigningKey(settings);
    const salt = deriveKey(signingKey, "password salt");
    return new OwnerAccess(salt, await hashPassword(password, salt), signingKey, settings);
  }

  /** Makes every owner token there is worthless. */
  endEverySignIn(): void {
    this.settings.write(SIGN_IN_ROUND_SETTING, String(this.signInRound + 1));
    this.tokenKey = this.deriveTokenKey();
  }

  /** How many times every sign-in has been ended. */
  private get signInRound(): number {
    return Number(this.settings.read(SIGN_IN_ROUND_SETTING) ?? 0);
  }

  /** The password and the round are part of the key, so a change to either one makes every older token worthless. */
  private deriveTokenKey(): Buffer {
    return deriveKey(this.signingKey, `owner tokens ${this.signInRound}`, this.passwordHash);
  }

  /** Whether too many password checks are waiting to take another one. */
  get isBusy(): boolean {
    return this.checks.isFull;
  }

  async isPassword(candidate: string): Promise<boolean> {
    const candidateHash = await this.checks.run(() => hashPassword(candidate, this.salt));
    return timingSafeEqual(candidateHash, this.passwordHash);
  }

  createToken(lifetimeMs: number): string {
    return createToken(this.tokenKey, { kind: "owner", expiresAt: Date.now() + lifetimeMs });
  }

  isOwnerToken(token: string | undefined): boolean {
    return token !== undefined && readToken(this.tokenKey, token, Date.now()) !== null;
  }
}
