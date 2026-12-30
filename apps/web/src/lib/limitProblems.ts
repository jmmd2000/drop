import { LIMIT_RANGES, type TransferLimits } from "@drop/protocol/client";

type LimitName = keyof TransferLimits;

/** The lowest and highest number for a limit on this server. */
export function rangeOf(name: LimitName, highestMBPerSecond: number): { min: number; max: number } {
  const { min, max } = LIMIT_RANGES[name];
  return { min, max: name === "maxMBPerSecond" ? Math.min(max, highestMBPerSecond) : max };
}

/** What is wrong with each limit that can't be saved. An empty field has no number, and counts as wrong. */
export function findLimitProblems(limits: Record<LimitName, number | null>, highestMBPerSecond: number): Partial<Record<LimitName, string>> {
  const problems: Partial<Record<LimitName, string>> = {};
  const format = new Intl.NumberFormat();
  for (const name of Object.keys(LIMIT_RANGES) as LimitName[]) {
    const { min, max } = rangeOf(name, highestMBPerSecond);
    const value = limits[name];
    if (value === null || !Number.isInteger(value) || value < min || value > max) {
      problems[name] = `Use a whole number from ${format.format(min)} to ${format.format(max)}.`;
    }
  }
  const { maxGBPerDayPerAddress: perAddress, maxGBPerDay: forEveryone } = limits;
  if (!problems.maxGBPerDayPerAddress && !problems.maxGBPerDay && Number(perAddress) > Number(forEveryone)) {
    problems.maxGBPerDayPerAddress = "This can't be more than the daily limit for everyone.";
  }
  return problems;
}
