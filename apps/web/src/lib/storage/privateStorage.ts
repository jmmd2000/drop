import type { FileSink } from "@drop/protocol/client";

/**
 * Received files go into the browser's private storage, which is on the disk and which only this site can read.
 * Every tab shares it, so each tab has a folder of its own in there.
 */

const RECEIVED_FOLDER = "received";

/** Writes straight to a file. TypeScript only knows it in a file that is always a worker. */
interface SyncAccessHandle {
  write(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  flush(): void;
  close(): void;
}

type WorkerFileHandle = FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncAccessHandle> };

async function openReceivedFolder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(RECEIVED_FOLDER, { create: true });
}

/**
 * Makes a file to receive into. It works only in a worker. The name on the disk is random, so a new transfer
 * can't write over a file that is still being saved, and nothing from the other side ends up in it.
 */
export async function createPrivateSink(tabID: string, onFinished: (file: File) => void): Promise<FileSink> {
  const folder = await (await openReceivedFolder()).getDirectoryHandle(tabID, { create: true });
  const storedName = crypto.randomUUID();
  const handle = (await folder.getFileHandle(storedName, { create: true })) as WorkerFileHandle;
  const access = await handle.createSyncAccessHandle();
  let writtenBytes = 0;

  return {
    async write(chunk) {
      const written = access.write(chunk, { at: writtenBytes });
      if (written !== chunk.length) throw new Error("There is no space left");
      writtenBytes += written;
    },
    async finish() {
      access.flush();
      access.close();
      onFinished(await handle.getFile());
    },
    async discard() {
      access.close();
      await folder.removeEntry(storedName);
    },
  };
}

/** Whether this window can store files at all. A private window in some browsers can't. */
export async function canStoreFiles(): Promise<boolean> {
  try {
    await openReceivedFolder();
    return true;
  } catch {
    return false;
  }
}

/** Whether there is space for this many bytes. */
export async function hasSpaceFor(bytes: number): Promise<boolean> {
  const { quota = 0, usage = 0 } = await navigator.storage.estimate();
  return quota - usage > bytes;
}

export async function listTabFolders(): Promise<string[]> {
  const folderNames: string[] = [];
  for await (const name of (await openReceivedFolder()).keys()) {
    folderNames.push(name);
  }
  return folderNames;
}

/** Removes files that a tab has received. */
export async function removeReceivedFiles(tabID: string, files: File[]): Promise<void> {
  const folder = await (await openReceivedFolder()).getDirectoryHandle(tabID, { create: true });
  // A file from here has its name on the disk, and not the one that the sender gave it.
  for (const { name } of files) await folder.removeEntry(name);
}

export async function removeTabFolder(tabID: string): Promise<void> {
  await (await openReceivedFolder()).removeEntry(tabID, { recursive: true });
}
