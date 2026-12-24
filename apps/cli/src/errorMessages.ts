import { DropError, type DropErrorCode } from "@drop/protocol/client";

const MESSAGES: Record<DropErrorCode, string> = {
  badOffer: "These files can't be sent.",
  cancelled: "Cancelled.",
  busy: "The server is busy. Try again soon.",
  connectionLost: "The connection was lost. Start again with a new code.",
  corrupt: "The transfer failed a check, so it was stopped. Start again with a new code.",
  declined: "The receiver declined the files.",
  expired: "Nobody joined before the code ran out.",
  invalidCode: "That code has a mistake in it. Check the number and the spelling of the words.",
  notFound: "Nobody is waiting with that code. It may have run out or been used.",
  protocolError: "The server and this tool don't understand each other.",
  serverUnreachable: "The server can't be reached. Check its address and your connection.",
  stalled: "The other side stopped answering. Start again with a new code.",
  transferIdle: "Nothing moved for too long, so the server ended the transfer.",
  transferTooLong: "The transfer took too long, so the server ended it.",
  upgradeRequired: "This tool and the server have different versions. Update the older one.",
  wrongCode: "That is the wrong code. It can't be tried again, so start again with a new one.",
};

/** What to show the person for any error. */
export function messageForError(error: unknown): string {
  if (error instanceof DropError) {
    if (error.code === "cancelled" && error.isFromPeer) return "The other side cancelled.";
    // Only this message says which rule a file breaks.
    return error.code === "badOffer" ? `${MESSAGES.badOffer} ${error.message}.` : MESSAGES[error.code];
  }
  return error instanceof Error ? error.message : String(error);
}
