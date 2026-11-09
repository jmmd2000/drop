import { expect, test } from "vitest";
import { WORDS } from "./wordList";

test("the word list matches the official BIP-39 English list", async () => {
  const fileText = new TextEncoder().encode(WORDS.join("\n") + "\n");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", fileText));
  const hash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  expect(hash).toBe("2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda");
});
