import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { CHUNK_BYTES, type FileSink, type FileSource } from "@drop/protocol/client";
import { numberedFileName, safeFileName } from "./fileNames";

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

/** Describes a file to send. Throws a message for the person if it can't be sent. */
export async function openSource(filePath: string): Promise<FileSource> {
  const details = await stat(filePath).catch(() => null);
  if (!details) throw new Error(`${filePath} can't be read.`);
  if (!details.isFile()) throw new Error(`${filePath} is not a file.`);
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
