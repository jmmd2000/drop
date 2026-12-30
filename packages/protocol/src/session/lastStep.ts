import { DropError, type DropErrorCode } from "../format/errors";

/** How a connection can end with nobody choosing to end it, and with nothing wrong with the files. */
const BREAKS: ReadonlySet<DropErrorCode> = new Set<DropErrorCode>([
  "connectionLost",
  "peerLeft",
  "stalled",
  "serverStopping",
  "transferIdle",
  "transferTooLong",
  "transferTooBig",
  "dailyLimitReached",
  "signedOut",
  "inviteExpired",
  "inviteRevoked",
]);

/** Runs what is left once every file has arrived. A connection that breaks then has cost nothing, so that isn't a failure. */
export async function runLastStep(step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (error) {
    if (!(error instanceof DropError) || !BREAKS.has(error.code)) throw error;
  }
}
