import { DropError, type CancelReason, type DropErrorCode } from "@drop/protocol/client";

const MESSAGES: Record<DropErrorCode, string> = {
  badOffer: "These files can't be sent.",
  busy: "The server is busy. Try again soon.",
  cancelled: "Cancelled.",
  connectionLost: "This computer lost its connection to the server. Start again with a new code.",
  corrupt: "The transfer failed a check, so it was stopped. Start again with a new code.",
  dailyLimitReached: "The server has moved as much as it can today. Try again tomorrow.",
  declined: "The receiver declined the files.",
  expired: "Nobody joined before the code ran out.",
  fileChanged: "A file changed while it was being sent.",
  invalidCode: "That code has a mistake in it. Check the number and the spelling of the words.",
  inviteExpired: "This invite has run out.",
  inviteInUse: "This invite already has a code that is waiting for someone.",
  inviteUsedUp: "This invite has no sends left.",
  inviteRevoked: "This invite has been ended.",
  notFound: "Nobody is waiting with that code. It may have run out or been used.",
  peerLeft: "The other side disconnected. Start again with a new code.",
  ownerOnly: "Only the owner can ask for files.",
  paused: "The server isn't taking new transfers right now. Try again later.",
  protocolError: "The server and this tool don't understand each other.",
  rateLimited: "Too many tries. Wait a minute, then try again.",
  readFailed: "A file can't be read.",
  sameRole: "That code is for the other direction. A code from drop send is for drop receive, and a code from drop request is for drop send --to.",
  saveFailed: "A file can't be saved.",
  serverStopping: "The server is restarting. Try again in a minute with a new code.",
  serverUnreachable: "The server can't be reached. Check its address and your connection.",
  signedOut: "This sign-in was ended from another device. Sign in again with: drop login",
  signInRequired: "Sign in first, with: drop login",
  stalled: "The other side stopped answering. Start again with a new code.",
  transferIdle: "Nothing moved for too long, so the server ended the transfer.",
  transferTooBig: "That is more than the server moves in one transfer, so it ended it.",
  transferTooLong: "The transfer took too long, so the server ended it.",
  upgradeRequired: "This tool and the server have different versions. Update the older one.",
  wrongCode: "That is the wrong code. It can't be tried again, so start again with a new one.",
};

/** When the other side ended the transfer, and gave this reason. */
const MESSAGES_FROM_PEER: Record<CancelReason, string> = {
  cancelled: "The other side cancelled.",
  corrupt: "The transfer failed a check on the other side. Start again with a new code.",
  fileChanged: "A file changed while the other side was sending it.",
  readFailed: "The other side couldn't read a file.",
  saveFailed: "The other side couldn't save a file.",
  stalled: "This side took too long to answer, so the other side stopped.",
};

/** These errors say which file it is, and what is wrong with it. */
const CODES_WITH_DETAILS: DropErrorCode[] = ["badOffer", "readFailed", "saveFailed"];

/** What to show the person for any error. */
export function messageForError(error: unknown): string {
  if (!(error instanceof DropError)) return error instanceof Error ? error.message : String(error);
  if (error.isFromPeer) return MESSAGES_FROM_PEER[error.code as CancelReason];
  return CODES_WITH_DETAILS.includes(error.code) ? `${error.message}.` : MESSAGES[error.code];
}
