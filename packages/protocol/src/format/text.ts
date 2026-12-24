const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

/** A size for people, such as "1.2 GB". A KB is 1,000 bytes. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unitIndex = 0;
  while (value >= 999.95 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }
  const digits = unitIndex === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${BYTE_UNITS[unitIndex]}`;
}

/** A length of time for people, such as "40 s", "5 min" or "1 h 20 min". */
export function formatDuration(seconds: number): string {
  if (seconds < 59.5) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const minutesOverTheHour = minutes % 60;
  const hours = `${Math.floor(minutes / 60)} h`;
  return minutesOverTheHour === 0 ? hours : `${hours} ${minutesOverTheHour} min`;
}
