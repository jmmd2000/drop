import { removeReceivedFiles } from "../storage/privateStorage";
import { clearTabStorage, TAB_ID } from "../storage/tabStorage";
import { FileSaver, type SavableFile } from "./fileSaver.svelte";

/** One line of a list of files. */
export interface FileRow {
  /** The same for as long as the line is on the page. */
  id: string;
  name: string;
  size: number;
  /** The file, once this device has it. */
  receivedFile?: File;
  /** The file, when this device is sending it. A folder has none. */
  sentFile?: File;
  /** The other device has the whole file. */
  isConfirmed?: boolean;
  /** A break left this one behind, while others arrived. */
  isMissing?: boolean;
}

/** Marks what a break left behind. When nothing arrived, no file stands out. */
export function markMissing(rows: FileRow[]): FileRow[] {
  const hasArrived = rows.some(row => row.receivedFile);
  return rows.map(row => ({ ...row, isMissing: hasArrived && !row.receivedFile }));
}

/** The files with something to save, and the names to save them under. */
export function listSavable(rows: FileRow[]): SavableFile[] {
  return rows.flatMap(({ receivedFile, name }) => (receivedFile ? [{ file: receivedFile, name }] : []));
}

/** What earlier transfers left on the page. The newest is first. */
export class ReceivedFiles {
  rows = $state.raw<FileRow[]>([]);
  readonly saver = new FileSaver();

  /** Adds the files of a transfer that is over, and the ones that never arrived. */
  keep(rows: FileRow[]): void {
    this.rows = [...markMissing(rows), ...this.rows];
  }

  /** Removes the lines of files that never arrived. */
  dropMissing(): void {
    this.rows = this.rows.filter(row => row.receivedFile);
  }

  /** Removes every file. A download that is still running stops. */
  async clear(): Promise<void> {
    this.saver.forget(listSavable(this.rows));
    this.rows = [];
    await clearTabStorage();
  }

  /** Removes the files that were saved. A download that is still running stops. */
  async clearSaved(): Promise<void> {
    const saved = listSavable(this.rows).filter(({ file }) => this.saver.isSaved(file));
    const savedFiles = saved.map(({ file }) => file);
    this.rows = this.rows.filter(row => !row.receivedFile || !savedFiles.includes(row.receivedFile));
    this.saver.forget(saved);
    await removeReceivedFiles(TAB_ID, savedFiles);
  }
}
