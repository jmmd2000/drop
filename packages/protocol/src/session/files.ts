import { DropError } from "../format/errors";
import type { OfferedFile } from "../format/peerMessages";
import type { Progress } from "./progressMeter";

/** A file to send. */
export interface FileSource extends OfferedFile {
  /** Reads the file from the start, in pieces of any size. */
  read(): AsyncIterable<Uint8Array>;
}

/** Where one received file goes. */
export interface FileSink {
  /** Resolves once the chunk is written. */
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
  /** Keeps the file. The session calls this only after the file has passed its checks. */
  finish(): Promise<void>;
  /** Removes whatever was written. The session never calls this after the file is kept. */
  discard(): Promise<void>;
}

/** Makes the place for one offered file. The session asks for one file at a time, in order. */
export type SinkFactory = (file: OfferedFile, fileNumber: number) => Promise<FileSink>;

/** Why a receiver can't join yet. */
export type RetryReason = "busy" | "rateLimited";

export type TransferEvent =
  /** The sender has a code to share, and it lasts this long. */
  | { type: "codeReady"; code: string; expiresInMs: number }
  /** The server can't let this side join yet, so it keeps trying. The code still works. */
  | { type: "waitingForServer"; reason: RetryReason }
  /** Both sides are there, with the same code. */
  | { type: "connected" }
  | { type: "accepted" }
  /** Progress over every file. Both sides count what the receiver has written. */
  | ({ type: "progress" } & Progress)
  /** This side has waited a while for the other one. The next progress means that it's back. */
  | { type: "peerQuiet" }
  /** The receiver has the whole file. On the sending side, the receiver has confirmed it. The hash is its SHA-256 as hex. */
  | { type: "fileFinished"; fileNumber: number; hash: string };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Reads a source, and names the file if that fails. */
export async function* readSource(file: FileSource): AsyncGenerator<Uint8Array> {
  try {
    yield* file.read();
  } catch (error) {
    // Reading a folder can already say what is wrong.
    if (error instanceof DropError) throw error;
    throw new DropError("readFailed", `${file.name} can't be read: ${describe(error)}`, { cause: error });
  }
}

/** Does one step of saving a file, and names the file if that fails. */
export async function save<Result>(file: OfferedFile, step: () => Promise<Result>): Promise<Result> {
  try {
    return await step();
  } catch (error) {
    throw new DropError("saveFailed", `${file.name} can't be saved: ${describe(error)}`, { cause: error });
  }
}

export function totalSize(files: Pick<OfferedFile, "size">[]): number {
  return files.reduce((total, file) => total + file.size, 0);
}
