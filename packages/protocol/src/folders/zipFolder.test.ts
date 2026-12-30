import { concatBytes } from "@noble/hashes/utils.js";
import { expect, test } from "vitest";
import { createFolderSource, MAX_FOLDER_FILES, type FolderFile } from "./zipFolder";

function createFile(path: string, content: string, claimedSize = content.length): FolderFile {
  return {
    path,
    size: claimedSize,
    modifiedAt: Date.UTC(2026, 0, 2),
    async *read() {
      yield new TextEncoder().encode(content);
    },
  };
}

async function readAll(files: FolderFile[]): Promise<{ promised: number; bytes: Uint8Array }> {
  const source = createFolderSource("Photos", files);
  const pieces: Uint8Array[] = [];
  for await (const piece of source.read()) pieces.push(piece);
  return { promised: source.size, bytes: concatBytes(...pieces) };
}

test("the zip is exactly as big as it was said to be, whatever the names and sizes", async () => {
  const { promised, bytes } = await readAll([createFile("a.txt", "hello"), createFile("sub/déjà vu 写真.txt", "x".repeat(70_000)), createFile("empty", "")]);
  expect(bytes.length).toBe(promised);
  const text = new TextDecoder().decode(bytes);
  expect(text).toContain("Photos/a.txt");
  expect(text).toContain("Photos/sub/déjà vu 写真.txt");
});

test.each([
  ["grew", 3],
  ["shrank", 9],
])("a file that %s since the offer ends the zip", async (_change, claimedSize) => {
  await expect(readAll([createFile("a.txt", "hello", claimedSize)])).rejects.toMatchObject({ code: "fileChanged" });
});

test("only one file is open at a time", async () => {
  let openFiles = 0;
  let mostOpen = 0;
  const files = Array.from({ length: 20 }, (_, index): FolderFile => ({
    ...createFile(`${index}.txt`, "hello"),
    async *read() {
      openFiles += 1;
      mostOpen = Math.max(mostOpen, openFiles);
      yield new TextEncoder().encode("hello");
      openFiles -= 1;
    },
  }));
  await readAll(files);
  expect(mostOpen).toBe(1);
});

test("an empty folder and one with too many files are refused", () => {
  expect(() => createFolderSource("Photos", [])).toThrow("Photos has no files in it");
  const tooMany = Array.from({ length: MAX_FOLDER_FILES + 1 }, (_, index) => createFile(`${index}`, ""));
  expect(() => createFolderSource("Photos", tooMany)).toThrow("Photos has more than 10,000 files");
});
