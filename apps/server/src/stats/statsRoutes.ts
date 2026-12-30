import { statsRangeSchema, type Stats, type StatsRange } from "@drop/protocol/server";
import { Hono } from "hono";
import type { AccessControl } from "../access/accessControl";
import { requireOwner } from "../access/signInTokens";
import { errorResponse, type HTTPEnvironment } from "../httpEnvironment";
import type { DailyBudget } from "../limits/dailyBudget";
import type { TotalName } from "../store/totalsStore";
import type { DailyTotals } from "./dailyTotals";
import { dayOf } from "./day";

const ONE_DAY_MS = 86_400_000;

/** The last days, oldest first and today last. */
function lastDays(count: number): string[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, index) => dayOf(now - (count - 1 - index) * ONE_DAY_MS));
}

function readStats(range: StatsRange, dailyBudget: DailyBudget, dailyTotals: DailyTotals): Stats {
  const days = lastDays(range);
  const [firstDay = ""] = days;
  const bytesByDay = new Map(dailyBudget.bytesSince(firstDay).map(({ day, bytes }) => [day, bytes]));
  const sums = dailyTotals.since(firstDay);
  const sumOf = (name: TotalName): number => sums.get(name) ?? 0;
  const movingMs = sumOf("movingMs");
  return {
    days: days.map(day => ({ day, bytes: bytesByDay.get(day) ?? 0 })),
    averageBytesPerSecond: movingMs === 0 ? null : (sumOf("movedBytes") / movingMs) * 1000,
    counts: {
      finished: sumOf("finished"),
      cancelled: sumOf("cancelled"),
      declined: sumOf("declined"),
      connectionLost: sumOf("connectionLost"),
      failed: sumOf("failed"),
      nobodyJoined: sumOf("nobodyJoined"),
      wrongCode: sumOf("wrongCode"),
      tooManyTries: sumOf("tooManyTries"),
      overLimit: sumOf("overLimit"),
    },
  };
}

/** What the owner sees about how much Drop is used. */
export function createStatsRoutes(access: AccessControl, dailyBudget: DailyBudget, dailyTotals: DailyTotals): Hono<HTTPEnvironment> {
  const routes = new Hono<HTTPEnvironment>();
  routes.get("/stats", requireOwner(access), context => {
    const range = statsRangeSchema.safeParse(context.req.query("days"));
    if (!range.success) return errorResponse(context, 400, "badRequest");
    return context.json(readStats(range.data, dailyBudget, dailyTotals));
  });
  return routes;
}
