import type { ServerErrorCode } from "@drop/protocol/server";

export type LogEvent =
  | "started"
  | "stopping"
  | "transferStarted"
  | "transferEnded"
  | "paused"
  | "resumed"
  | "limitsChanged"
  | "settingsNotRead"
  | "refused"
  | "usageNotSaved"
  | "totalsNotSaved"
  | "transfersCutOff"
  | "signedIn"
  | "signInFailed"
  | "signedOutEverywhere"
  | "inviteCreated"
  | "inviteOpened"
  | "inviteRevoked"
  | "cleanupFailed"
  | "sendNotSaved"
  | "requestFailed";

/** Writes one line of JSON. Details can only be numbers and error codes, so an address or a room number can't end up in a log. */
export function logEvent(event: LogEvent, details: Record<string, number | ServerErrorCode> = {}): void {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), event, ...details })}\n`);
}
