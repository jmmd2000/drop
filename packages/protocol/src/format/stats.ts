import { z } from "./zod";

/** How many days the owner can look back over. Today is one of them. */
export const STATS_RANGES = [7, 30, 365] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export const statsRangeSchema = z.coerce.number().pipe(z.literal(STATS_RANGES));

const countSchema = z.number().int().min(0);

export const statsSchema = z.object({
  /** Every day in the range, oldest first. A day is in UTC, and written like 2026-11-09. */
  days: z.array(z.object({ day: z.string(), bytes: countSchema })),
  /** Over the time that data moved. Null when nothing did. */
  averageBytesPerSecond: z.number().nullable(),
  counts: z.object({
    finished: countSchema,
    cancelled: countSchema,
    declined: countSchema,
    connectionLost: countSchema,
    failed: countSchema,
    nobodyJoined: countSchema,
    wrongCode: countSchema,
    tooManyTries: countSchema,
    overLimit: countSchema,
  }),
});
export type Stats = z.infer<typeof statsSchema>;
