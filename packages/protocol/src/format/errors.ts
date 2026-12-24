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
  /** The other side left, or the connection dropped. */
  | "connectionLost"
  /** Something from the other side failed a check, so none of it can be trusted. */
  | "corrupt";

/** A failure that a person can meet. The code says what happened, and each client picks its own words for it. */
export class DropError extends Error {
  readonly code: DropErrorCode;

  constructor(code: DropErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DropError";
    this.code = code;
  }
}
