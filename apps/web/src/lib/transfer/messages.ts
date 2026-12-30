import type { DropErrorCode, OfferedFile, TransferEvent } from "@drop/protocol/client";

import type { PickedItem } from "./pickedFiles";

/** What the page tells the worker. Each worker runs one transfer. */
export type MessageToWorker =
  /** A File is only a reference, so the worker reads its content straight from the disk. */
  | { type: "send"; siteURL: string; items: PickedItem[]; requestCode?: string }
  | { type: "receive"; siteURL: string; code: string; tabID: string }
  /** Asks for files, and gets a code to share. */
  | { type: "request"; siteURL: string; tabID: string }
  /** What the person said to the offer. */
  | { type: "answer"; isAccepted: boolean }
  | { type: "cancel" };

/** A DropError, as plain data. */
export interface Failure {
  code: DropErrorCode;
  /** The other side ended the transfer, and this is the reason it gave. */
  isFromPeer: boolean;
  message: string;
}

/** What the worker tells the page. */
export type MessageFromWorker =
  | { type: "event"; event: TransferEvent }
  | { type: "offered"; files: OfferedFile[] }
  /** A file has arrived whole and passed its check. It's in private storage, and this is a reference to it. */
  | { type: "fileReceived"; file: File }
  /** Only a receiver can decline, so a send is always accepted by the time it finishes. */
  | { type: "finished"; isAccepted: boolean }
  | { type: "failed"; failure: Failure };
