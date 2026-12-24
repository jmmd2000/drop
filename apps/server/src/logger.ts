export type LogEvent = "started" | "stopping";

/** Writes one line of JSON. Details can only be numbers, so an address or a code can't end up in a log. */
export function logEvent(event: LogEvent, details: Record<string, number> = {}): void {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), event, ...details })}\n`);
}
