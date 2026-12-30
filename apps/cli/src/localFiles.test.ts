import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createFileSink, openSource } from "./localFiles";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-test-"));
});

afterEach(() => rm(folder, { recursive: true }));

async function save(name: string, ...parts: string[]): Promise<string> {
  let savedPath = "";
  const sink = await createFileSink(folder, name, saved => (savedPath = saved));
  for (const part of parts) {
    await sink.write(new TextEncoder().encode(part));
  }
  await sink.finish();
  return savedPath;
}

test("saves every chunk in order, and leaves no temporary file", async () => {
  const savedPath = await save("notes.txt", "one ", "two ", "three");
  await expect(readFile(savedPath, "utf8")).resolves.toBe("one two three");
  await expect(readdir(folder)).resolves.toEqual(["notes.txt"]);
});

test("never replaces a file, and takes the next free number", async () => {
  await writeFile(path.join(folder, "photo.jpg"), "mine");
  await expect(save("photo.jpg", "theirs")).resolves.toBe(path.join(folder, "photo (2).jpg"));
  await expect(save("photo.jpg", "theirs")).resolves.toBe(path.join(folder, "photo (3).jpg"));
  await expect(readFile(path.join(folder, "photo.jpg"), "utf8")).resolves.toBe("mine");
});

test("doesn't write through a link that has the file's name", async () => {
  const target = path.join(folder, "target.txt");
  await writeFile(target, "mine");
  await symlink(target, path.join(folder, "note.txt"));
  await save("note.txt", "theirs");
  await expect(readFile(target, "utf8")).resolves.toBe("mine");
});

test("stays in its folder, whatever the name says", async () => {
  await expect(save("../escape.txt", "x")).resolves.toBe(path.join(folder, "escape.txt"));
});

test("leaves nothing behind when it's discarded", async () => {
  const sink = await createFileSink(folder, "a.bin", () => undefined);
  await sink.write(new Uint8Array(3));
  await sink.discard();
  await expect(readdir(folder)).resolves.toEqual([]);
});

test("a folder is sent as one zip, without the links in it", async () => {
  const outside = path.join(folder, "outside.txt");
  await writeFile(outside, "secret");
  const photos = path.join(folder, "Photos");
  await mkdir(path.join(photos, "2026"), { recursive: true });
  await writeFile(path.join(photos, "a.txt"), "first");
  await writeFile(path.join(photos, "2026", "b.txt"), "second");
  await symlink(outside, path.join(photos, "link.txt"));
  await symlink(folder, path.join(photos, "up"));

  const source = await openSource(photos);
  expect(source.name).toBe("Photos.zip");
  const pieces: Uint8Array[] = [];
  for await (const piece of source.read()) pieces.push(piece);
  const zip = Buffer.concat(pieces);
  expect(zip.length).toBe(source.size);
  expect(zip.includes("Photos/a.txt")).toBe(true);
  expect(zip.includes("Photos/2026/b.txt")).toBe(true);
  expect(zip.includes("link.txt")).toBe(false);
  expect(zip.includes("secret")).toBe(false);
});
