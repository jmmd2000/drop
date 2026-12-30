import { formatBytes, type Stats } from "@drop/protocol/client";

/** One bar of a chart. */
export interface Bar {
  label: string;
  /** Has the year too, when the label could mean two bars. */
  fullLabel: string;
  bytes: number;
}

/** A size with no needless zero, such as "40 GB". */
export function formatShortBytes(bytes: number): string {
  return formatBytes(bytes).replace(".0 ", " ");
}

const dayFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
const monthAndYearFormat = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric", timeZone: "UTC" });

export function barsByDay(days: Stats["days"]): Bar[] {
  return days.map(({ day, bytes }) => {
    const label = dayFormat.format(new Date(day));
    return { label, fullLabel: label, bytes };
  });
}

/** The first month can be missing its first days. */
export function barsByMonth(days: Stats["days"]): Bar[] {
  const bytesByMonth = new Map<string, number>();
  for (const { day, bytes } of days) {
    const month = day.slice(0, 7);
    bytesByMonth.set(month, (bytesByMonth.get(month) ?? 0) + bytes);
  }
  return [...bytesByMonth].map(([month, bytes]) => {
    const date = new Date(month);
    return { label: monthFormat.format(date), fullLabel: monthAndYearFormat.format(date), bytes };
  });
}

/** Each has a half that is easy to read too. */
const SCALE_STEPS = [1, 2, 4, 6, 8, 10];

/** The top of a chart's scale: the first round number that no bar goes over. */
export function topOfScale(bars: Bar[]): number {
  const highest = Math.max(...bars.map(({ bytes }) => bytes), 1);
  const power = 10 ** Math.floor(Math.log10(highest));
  return (SCALE_STEPS.find(step => step * power >= highest) ?? 10) * power;
}
