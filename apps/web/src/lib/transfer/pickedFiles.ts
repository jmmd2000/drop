import { checkFilesCanBeOffered, formatBytes, totalSize } from "@drop/protocol/client";

export type PickedFiles = { ok: true; files: File[] } | { ok: false; problem: string };

/** Checks files that someone picked, before they get a code for them. */
export function checkPickedFiles(files: File[], maxBytes: number): PickedFiles {
  if (totalSize(files) > maxBytes) return { ok: false, problem: `You can send up to ${formatBytes(maxBytes)} at once.` };
  try {
    checkFilesCanBeOffered(files);
    return { ok: true, files };
  } catch (error) {
    return { ok: false, problem: `${(error as Error).message}.` };
  }
}

/** Takes the files out of a drop. A browser gives a dropped folder as a file that can't be read, so folders are refused. */
export function readDroppedFiles(transfer: DataTransfer, maxBytes: number): PickedFiles {
  const hasFolder = Array.from(transfer.items).some(item => item.webkitGetAsEntry()?.isDirectory);
  if (hasFolder) return { ok: false, problem: "Folders can't be sent. Zip the folder first." };
  return checkPickedFiles(Array.from(transfer.files), maxBytes);
}
