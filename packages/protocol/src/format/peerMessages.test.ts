import { describe, expect, test } from "vitest";
import { MAX_CONTROL_JSON_BYTES } from "./frames";
import { MAX_OFFERED_FILES, offeredFilesSchema } from "./peerMessages";

function accepts(name: string): boolean {
  return offeredFilesSchema.safeParse([{ name, size: 1, type: "" }]).success;
}

describe("offered file names", () => {
  test.each(["photo.jpg", "语言 file (2).txt", "صورة.png", "a".repeat(255)])("allow %j", name => {
    expect(accepts(name)).toBe(true);
  });

  test.each([
    { reason: "is empty", name: "" },
    { reason: "has a line break", name: "a\nb" },
    { reason: "has a terminal escape", name: "a\u001b[31mb" },
    { reason: "has a direction override", name: "photo‮gpj.exe" },
    { reason: "is over 255 bytes", name: "语".repeat(86) },
  ])("refuse a name that $reason", ({ name }) => {
    expect(accepts(name)).toBe(false);
  });
});

test("the biggest allowed offer fits in one control message", () => {
  // A quote takes one byte in the name and two in the JSON, which is the most a name can grow.
  const file = { name: '"'.repeat(255), size: Number.MAX_SAFE_INTEGER, type: '"'.repeat(255) };
  const files = Array.from({ length: MAX_OFFERED_FILES }, () => file);
  expect(offeredFilesSchema.safeParse(files).success).toBe(true);
  expect(JSON.stringify({ type: "offer", files }).length).toBeLessThan(MAX_CONTROL_JSON_BYTES);
  expect(offeredFilesSchema.safeParse([...files, file]).success).toBe(false);
});
