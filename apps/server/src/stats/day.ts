/** The day of a time, in UTC, written like 2026-11-09. */
export function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}
