import type { DropErrorCode, TransferEvent } from "@drop/protocol/client";

/** What the page tells the worker. Each worker runs one transfer. */
export type MessageToWorker =
  /** A File is only a reference, so the worker reads its content straight from the disk. */
  { type: "send"; siteURL: string; files: File[] } | { type: "cancel" };

/** A DropError, as plain data. */
export interface Failure {
  code: DropErrorCode;
  /** The other side ended the transfer, and this is the reason it gave. */
  isFromPeer: boolean;
  message: string;
}

/** What the worker tells the page. */
export type MessageFromWorker = { type: "event"; event: TransferEvent } | { type: "finished" } | { type: "failed"; failure: Failure };
