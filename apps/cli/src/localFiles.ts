import { randomUUID } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { lstat, open, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { CHUNK_BYTES, createFolderSource, MAX_FOLDER_FILES, type FileSink, type FileSource, type FolderFile } from "@drop/protocol/client";
import { numberedFileName, safeFileName } from "./fileNames";

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

/** A link that takes a file's place after the folder was listed isn't followed. Windows has no such flag. */
const READ_WITHOUT_LINKS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

async function* readFolderFile(filePath: string): AsyncGenerator<Uint8Array> {
  const handle = await open(filePath, READ_WITHOUT_LINKS);
  // The stream closes the handle at its end.
  yield* handle.createReadStream({ highWaterMark: CHUNK_BYTES });
}

/** Lists the files in a folder and the folders in it. Links are left out, so nothing outside the folder is sent. */
async function listFolder(folderPath: string): Promise<FolderFile[]> {
  const files: FolderFile[] = [];
  const foldersLeft = [""];
  // One more than the most is enough to know that there are too many.
  while (foldersLeft.length > 0 && files.length <= MAX_FOLDER_FILES) {
    const subfolder = foldersLeft.pop() ?? "";
    for (const entry of await readdir(path.join(folderPath, subfolder), { withFileTypes: true })) {
      const entryPath = subfolder ? `${subfolder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) foldersLeft.push(entryPath);
      if (!entry.isFile()) continue;
      const fullPath = path.join(folderPath, entryPath);
      const { size, mtimeMs } = await lstat(fullPath);
      files.push({ path: entryPath, size, modifiedAt: mtimeMs, read: () => readFolderFile(fullPath) });
    }
  }
  return files.sort((first, second) => (first.path < second.path ? -1 : 1));
}

/** Describes a file to send, or a folder, which goes as one zip. Throws a message for the person if it can't be sent. */
export async function openSource(filePath: string): Promise<FileSource> {
  const details = await stat(filePath).catch(() => null);
  if (!details) throw new Error(`${filePath} can't be read.`);
  if (details.isDirectory()) {
    // The full path has a name even when someone types a dot.
    return createFolderSource(path.basename(path.resolve(filePath)), await listFolder(filePath));
  }
  if (!details.isFile()) throw new Error(`${filePath} is not a file or a folder.`);
  return {
    name: path.basename(filePath),
    size: details.size,
    type: "",
    read: () => createReadStream(filePath, { highWaterMark: CHUNK_BYTES }),
  };
}

/** Moves a finished file to its name, or to a numbered one if that is taken. Resolves with the path it got. */
async function moveIntoPlace(partialPath: string, folder: string, name: string): Promise<string> {
  for (let number = 1; ; number++) {
    const finalPath = path.join(folder, number === 1 ? name : numberedFileName(name, number));
    try {
      // "wx" fails if anything has the name already, so this reserves it. The rename then replaces only the empty file made here.
      const reservation = await open(finalPath, "wx");
      await reservation.close();
    } catch (error) {
      if (hasErrorCode(error, "EEXIST")) continue;
      throw error;
    }
    try {
      await rename(partialPath, finalPath);
    } catch (error) {
      await rm(finalPath, { force: true });
      throw error;
    }
    return finalPath;
  }
}

/** Writes a received file into a folder. The file has a temporary name until it's complete, and never replaces another file. */
export async function createFileSink(folder: string, offeredName: string, onSaved: (savedPath: string) => void): Promise<FileSink> {
  const partialPath = path.join(folder, `.drop-${randomUUID()}.part`);
  const handle = await open(partialPath, "wx");
  return {
    async write(chunk) {
      await handle.writeFile(chunk);
    },
    async finish() {
      await handle.close();
      onSaved(await moveIntoPlace(partialPath, folder, safeFileName(offeredName)));
    },
    async discard() {
      // A full disk can make the close fail too, and the file still has to go.
      await handle.close().catch(() => undefined);
      await rm(partialPath, { force: true });
    },
  };
}
