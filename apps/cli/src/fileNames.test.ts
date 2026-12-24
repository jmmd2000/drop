import { describe, expect, test } from "vitest";
import { numberedFileName, safeFileName } from "./fileNames";

describe("safeFileName", () => {
  test.each([
    ["photo.jpg", "photo.jpg"],
    ["../../etc/passwd", "passwd"],
    ["C:\\Windows\\evil.dll", "evil.dll"],
    [".bashrc", "bashrc"],
    ["..", "file"],
    ["folder/", "file"],
    ["what?.txt", "what.txt"],
    ["report. ", "report"],
    ["CON.txt", "_CON.txt"],
    ["语言.txt", "语言.txt"],
  ])("%j becomes %j", (name, expected) => {
    expect(safeFileName(name)).toBe(expected);
  });
});

describe("numberedFileName", () => {
  test.each([
    ["photo.jpg", "photo (2).jpg"],
    ["README", "README (2)"],
    ["archive.tar.gz", "archive.tar (2).gz"],
  ])("%j becomes %j", (name, expected) => {
    expect(numberedFileName(name, 2)).toBe(expected);
  });

  test("shortens a name that is already at the limit, and keeps its extension", () => {
    const numbered = numberedFileName(`${"语".repeat(83)}.txt`, 10);
    expect(Buffer.byteLength(numbered)).toBeLessThanOrEqual(255);
    expect(numbered).toMatch(/语 \(10\)\.txt$/);
  });
});
