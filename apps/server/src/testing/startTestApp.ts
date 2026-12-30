import { startApp, type RunningApp } from "../app";
import { DEFAULT_LIMITS, type TransferLimits } from "@drop/protocol/server";
import { loadConfig } from "../config";

export const OWNER_PASSWORD = "a password for tests";

export interface TestApp extends RunningApp {
  /** Signs a client in as the owner. */
  ownerToken: string;
}

/** Starts a real server on a free port, with settings and limits that a test can replace. A limit can be smaller than the owner could make it. */
export async function startTestApp(settings: Record<string, string | undefined> = {}, limits: Partial<TransferLimits> = {}): Promise<TestApp> {
  const app = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0", DATABASE_PATH: ":memory:", OWNER_PASSWORD, ...settings }));
  app.transferSettings.setLimits({ ...DEFAULT_LIMITS, ...limits });
  return { ...app, ownerToken: app.access.owner.createToken(3_600_000) };
}
