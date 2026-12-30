import type { ServerErrorCode } from "./serverMessages";

export type DropErrorCode =
  | ServerErrorCode
  /** The code has a mistake in it, so nothing was sent. */
  | "invalidCode"
  | "serverUnreachable"
  /** The two sides have different codes. */
  | "wrongCode"
  /** The files can't be offered, such as a name that isn't allowed. */
  | "badOffer"
  /** The receiver said no. */
  | "declined"
  /** A person stopped the transfer. */
  | "cancelled"
  /** The receiver couldn't write a file. */
  | "saveFailed"
  /** The sender couldn't read a file. */
  | "readFailed"
  /** A file was not the size it was offered as by the time it was sent. */
  | "fileChanged"
  /** The other side is connected, but has stopped answering. */
  | "stalled"
  /** The other side left, or its connection dropped. */
  | "peerLeft"
  /** This side's own connection dropped. */
  | "connectionLost"
  /** Something from the other side failed a check, so none of it can be trusted. */
  | "corrupt";

/** A failure that a person can meet. The code says what happened, and each client picks its own words for it. */
export class DropError extends Error {
  readonly code: DropErrorCode;
  /** The other side ended the transfer, and this is the reason it gave. */
  readonly isFromPeer: boolean;

  constructor(code: DropErrorCode, message: string, options: ErrorOptions & { isFromPeer?: boolean } = {}) {
    super(message, options);
    this.name = "DropError";
    this.code = code;
    this.isFromPeer = options.isFromPeer ?? false;
  }
}
