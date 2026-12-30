import { z } from "./zod";

/** The limits on transfers that the owner can change, and the lowest and highest number for each. */
export const LIMIT_RANGES = {
  /** How long a code waits for someone to join, when its owner sends. */
  sendCodeMinutes: { min: 1, max: 1440 },
  /** The same when its owner receives. The website replaces this kind of code a minute before it runs out. */
  receiveCodeMinutes: { min: 5, max: 1440 },
  maxGBPerTransfer: { min: 1, max: 1000 },
  maxMBPerSecond: { min: 1, max: 1000 },
  maxGBPerDayPerAddress: { min: 1, max: 100_000 },
  maxGBPerDay: { min: 1, max: 100_000 },
};

export type TransferLimits = Record<keyof typeof LIMIT_RANGES, number>;

export const DEFAULT_LIMITS: TransferLimits = {
  sendCodeMinutes: 10,
  receiveCodeMinutes: 60,
  maxGBPerTransfer: 20,
  maxMBPerSecond: 40,
  maxGBPerDayPerAddress: 50,
  maxGBPerDay: 200,
};

function numberIn({ min, max }: { min: number; max: number }) {
  return z.number().int().min(min).max(max);
}

export const transferLimitsSchema = z
  .object({
    sendCodeMinutes: numberIn(LIMIT_RANGES.sendCodeMinutes),
    receiveCodeMinutes: numberIn(LIMIT_RANGES.receiveCodeMinutes),
    maxGBPerTransfer: numberIn(LIMIT_RANGES.maxGBPerTransfer),
    maxMBPerSecond: numberIn(LIMIT_RANGES.maxMBPerSecond),
    maxGBPerDayPerAddress: numberIn(LIMIT_RANGES.maxGBPerDayPerAddress),
    maxGBPerDay: numberIn(LIMIT_RANGES.maxGBPerDay),
  })
  .refine(({ maxGBPerDayPerAddress, maxGBPerDay }) => maxGBPerDayPerAddress <= maxGBPerDay);

export const pauseRequestSchema = z.object({ isPaused: z.boolean() });

/** What the owner's settings page shows about transfers. */
export const transferStatusSchema = z.object({
  isPaused: z.boolean(),
  limits: transferLimitsSchema,
  /** The server's own limit for all transfers together. One transfer can't be allowed more. */
  highestMBPerSecond: z.number(),
  bytesUsedToday: z.number(),
});
export type TransferStatus = z.infer<typeof transferStatusSchema>;
