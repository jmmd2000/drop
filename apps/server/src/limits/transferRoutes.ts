import { pauseRequestSchema, transferLimitsSchema, type TransferStatus } from "@drop/protocol/server";
import { Hono } from "hono";
import type { AccessControl } from "../access/accessControl";
import { requireOwner } from "../access/signInTokens";
import type { Config } from "../config";
import { errorResponse, type HTTPEnvironment } from "../httpEnvironment";
import { logEvent } from "../logger";
import type { DailyBudget } from "./dailyBudget";
import type { TransferSettings } from "./transferSettings";

const MB = 1_000_000;

/** Pausing transfers and changing their limits. */
export function createTransferRoutes(config: Config, access: AccessControl, settings: TransferSettings, dailyBudget: DailyBudget): Hono<HTTPEnvironment> {
  const routes = new Hono<HTTPEnvironment>();
  const highestMBPerSecond = Math.max(1, Math.floor(config.MAX_BYTES_PER_SECOND / MB));

  const describeStatus = (): TransferStatus => ({ isPaused: settings.isPaused, limits: settings.limits, highestMBPerSecond, bytesUsedToday: dailyBudget.bytesUsedToday });

  routes.use("/transfers/*", requireOwner(access));
  routes.get("/transfers/status", context => context.json(describeStatus()));

  routes.put("/transfers/paused", async context => {
    const request = pauseRequestSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return errorResponse(context, 400, "badRequest");
    settings.setPaused(request.data.isPaused);
    logEvent(request.data.isPaused ? "paused" : "resumed");
    return context.json(describeStatus());
  });

  routes.put("/transfers/limits", async context => {
    const request = transferLimitsSchema.safeParse(await context.req.json().catch(() => null));
    if (!request.success || request.data.maxMBPerSecond > highestMBPerSecond) return errorResponse(context, 400, "badRequest");
    settings.setLimits(request.data);
    logEvent("limitsChanged");
    return context.json(describeStatus());
  });

  return routes;
}
