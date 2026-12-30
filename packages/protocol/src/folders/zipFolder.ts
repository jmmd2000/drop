import { makeZip, predictLength } from "client-zip";
import { DropError } from "../format/errors";
import { readStream } from "./readStream";
import type { FileSource } from "../session/files";

export const MAX_FOLDER_FILES = 10_000;

/** One file in a folder that is sent. */
export interface FolderFile {
  /** Where it is inside the folder, with "/" between the parts. */
  path: string;
  size: number;
  /** In milliseconds since 1970. */
  modifiedAt: number;
  /** Reads the file from the start, in pieces of any size. */
  read(): AsyncIterable<Uint8Array>;
}

/** Every file goes under the folder's own name, so unpacking the zip gives the folder back. */
function describeEntry(folderName: string, { path, size, modifiedAt }: Omit<FolderFile, "read">) {
  return { name: `${folderName}/${path}`, size, lastModified: new Date(modifiedAt) };
}

/** The exact size of the zip, which the offer needs before anything is read. */
export function zipSize(folderName: string, files: Omit<FolderFile, "read">[]): number {
  return Number(predictLength(files.map(file => describeEntry(folderName, file))));
}

/** Throws a message for the person if a folder can't be sent. */
export function checkFolderCanBeSent(folderName: string, fileCount: number): void {
  if (fileCount === 0) throw new DropError("badOffer", `${folderName} has no files in it`);
  if (fileCount > MAX_FOLDER_FILES) throw new DropError("badOffer", `${folderName} has more than ${MAX_FOLDER_FILES.toLocaleString("en-IE")} files`);
}

/** Fails if the file isn't the size it was when the offer was made. A zip with a wrong size in it can't be opened. */
async function* readWhole(file: FolderFile): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  let bytesRead = 0;
  for await (const piece of file.read()) {
    bytesRead += piece.length;
    if (bytesRead > file.size) break;
    yield piece as Uint8Array<ArrayBuffer>;
  }
  if (bytesRead !== file.size) throw new DropError("fileChanged", `${file.path} changed while it was being sent`);
}

/** A folder as one zip that is made while it's read. It isn't compressed, or its size couldn't be known first. */
export function createFolderSource(folderName: string, files: FolderFile[]): FileSource {
  checkFolderCanBeSent(folderName, files.length);

  // The zip asks for one file at a time, so only one is ever open.
  function* listEntries() {
    for (const file of files) yield { ...describeEntry(folderName, file), input: readWhole(file) };
  }

  return {
    name: `${folderName}.zip`,
    size: zipSize(folderName, files),
    type: "application/zip",
    read: () => readStream(makeZip(listEntries())),
  };
}
