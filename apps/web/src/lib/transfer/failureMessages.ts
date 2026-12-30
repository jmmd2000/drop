import type { CancelReason, DropErrorCode } from "@drop/protocol/client";
import type { Failure } from "./messages";

const MESSAGES: Record<DropErrorCode, string> = {
  badOffer: "These files can't be sent.",
  busy: "The server is busy. Try again soon.",
  cancelled: "You cancelled.",
  connectionLost: "This device lost its connection. Start again with a new code.",
  corrupt: "The transfer failed a check, so it was stopped. Start again with a new code.",
  dailyLimitReached: "The server has moved as much as it can today. Try again tomorrow.",
  declined: "The other person said no.",
  expired: "Nobody used the code in time.",
  fileChanged: "A file changed while it was being sent.",
  invalidCode: "That code has a mistake in it.",
  inviteExpired: "Your invite has run out.",
  inviteInUse: "Your invite already has a code that is waiting.",
  inviteRevoked: "Your invite has been ended.",
  inviteUsedUp: "Your invite has no sends left.",
  notFound: "Nobody is waiting with that code. It may have run out or been used.",
  peerLeft: "The other device disconnected. Start again with a new code.",
  ownerOnly: "Only the owner can ask for files.",
  paused: "The server isn't taking new transfers right now. Try again later.",
  protocolError: "Something went wrong. Reload the page and try again.",
  rateLimited: "Too many tries. Wait a minute, then try again.",
  readFailed: "A file can't be read.",
  sameRole: "That code is for the other direction.",
  saveFailed: "A file can't be saved.",
  serverStopping: "The server is restarting. Try again in a minute.",
  serverUnreachable: "The server can't be reached. Check your connection.",
  signedOut: "You were signed out on another device.",
  signInRequired: "You need to sign in to send.",
  stalled: "The other device stopped answering. Start again with a new code.",
  transferIdle: "Nothing moved for too long, so the transfer was ended.",
  transferTooBig: "That is more than you can send at once.",
  transferTooLong: "The transfer took too long, so it was ended.",
  upgradeRequired: "This page is out of date. Reload it.",
  wrongCode: "Wrong code. It can't be tried again, so ask for a new one.",
};

/** While this device waits for one that has gone quiet. A phone does that when its screen locks. */
export const PEER_QUIET = { title: "The other device has stopped responding", detail: "Its screen may be locked." };

/** When the other side ended the transfer, and gave this reason. */
const MESSAGES_FROM_PEER: Record<CancelReason, string> = {
  cancelled: "The other person cancelled.",
  corrupt: "The transfer failed a check on the other device. Start again with a new code.",
  fileChanged: "A file changed while the other device was sending it.",
  readFailed: "The other device couldn't read a file.",
  saveFailed: "The other device couldn't save a file.",
  stalled: "This device took too long to answer, so the other one stopped.",
};

export function messageForFailure({ code, isFromPeer }: Failure): string {
  return isFromPeer ? MESSAGES_FROM_PEER[code as CancelReason] : MESSAGES[code];
}
