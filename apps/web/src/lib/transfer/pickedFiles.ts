import { checkFilesCanBeOffered, checkFolderCanBeSent, formatBytes, MAX_FOLDER_FILES, totalSize, zipSize } from "@drop/protocol/client";

export interface PickedFolderFile {
  /** Where it is inside the folder. */
  path: string;
  file: File;
}

/** A folder that goes as one zip. */
export interface PickedFolder {
  folderName: string;
  /** The name and the size of the zip. */
  name: string;
  size: number;
  files: PickedFolderFile[];
}

export type PickedItem = File | PickedFolder;

export type Picked = { ok: true; items: PickedItem[] } | { ok: false; problem: string };

/** Lists a file as the zip needs it, apart from its content. */
export function describeFolderFile({ path, file }: PickedFolderFile) {
  return { path, size: file.size, modifiedAt: file.lastModified };
}

function createFolder(folderName: string, files: PickedFolderFile[]): PickedFolder {
  checkFolderCanBeSent(folderName, files.length);
  return { folderName, name: `${folderName}.zip`, size: zipSize(folderName, files.map(describeFolderFile)), files };
}

/** Checks what someone picked, before they get a code for it. */
function check(items: PickedItem[], maxBytes: number): Picked {
  if (totalSize(items) > maxBytes) return { ok: false, problem: `You can send up to ${formatBytes(maxBytes)} at once.` };
  checkFilesCanBeOffered(items.map(({ name, size }) => ({ name, size, type: "" })));
  return { ok: true, items };
}

function describeProblem(error: unknown): Picked {
  return { ok: false, problem: `${error instanceof Error ? error.message : String(error)}.` };
}

export function checkPickedFiles(files: File[], maxBytes: number): Picked {
  try {
    return check(files, maxBytes);
  } catch (error) {
    return describeProblem(error);
  }
}

/** Makes one folder from the files that the browser lists when someone picks a folder. Each has a path that starts with the folder's name. */
export function checkPickedFolder(files: File[], maxBytes: number): Picked {
  try {
    const [folderName = "This folder"] = files[0]?.webkitRelativePath.split("/") ?? [];
    const inside = files.map(file => ({ path: file.webkitRelativePath.slice(folderName.length + 1), file }));
    return check([createFolder(folderName, inside)], maxBytes);
  } catch (error) {
    return describeProblem(error);
  }
}

function readFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

/** The browser gives a folder's entries some at a time, and an empty list at the end. */
async function readEntries(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const entries: FileSystemEntry[] = [];
  while (true) {
    const next = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (next.length === 0) return entries;
    entries.push(...next);
  }
}

async function readFolder(folder: FileSystemDirectoryEntry): Promise<PickedFolder> {
  const files: PickedFolderFile[] = [];
  const foldersLeft = [folder];
  // One more than the most is enough to know that there are too many.
  for (let next = foldersLeft.pop(); next && files.length <= MAX_FOLDER_FILES; next = foldersLeft.pop()) {
    for (const entry of await readEntries(next)) {
      if (entry.isDirectory) foldersLeft.push(entry as FileSystemDirectoryEntry);
      if (entry.isFile) files.push({ path: entry.fullPath.slice(folder.fullPath.length + 1), file: await readFile(entry as FileSystemFileEntry) });
    }
  }
  return createFolder(folder.name, files);
}

/** Takes the files and folders out of a drop. The browser empties the drop once its event is over, so everything is taken out before the first wait. */
export async function readDrop(transfer: DataTransfer, maxBytes: number): Promise<Picked> {
  const files = Array.from(transfer.files);
  const folders = Array.from(transfer.items).flatMap(item => {
    const entry = item.webkitGetAsEntry();
    return entry?.isDirectory ? [entry as FileSystemDirectoryEntry] : [];
  });
  if (folders.length === 0) return checkPickedFiles(files, maxBytes);

  // The browser also lists each folder among the files, as one that can't be read.
  const folderNames = new Set(folders.map(folder => folder.name));
  try {
    const items: PickedItem[] = files.filter(file => !folderNames.has(file.name));
    for (const folder of folders) items.push(await readFolder(folder));
    return check(items, maxBytes);
  } catch (error) {
    return describeProblem(error);
  }
}
