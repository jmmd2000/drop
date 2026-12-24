import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";

export const OWNER_PASSWORD = "a password for tests";

export interface TestApp extends RunningApp {
  /** Signs a client in as the owner. */
  ownerToken: string;
}

/** Starts a real server on a free port, with settings that a test can replace. */
export async function startTestApp(settings: Record<string, string | undefined> = {}): Promise<TestApp> {
  const app = await startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0", DATABASE_PATH: ":memory:", OWNER_PASSWORD, ...settings }));
  return { ...app, ownerToken: app.access.owner.createToken(3_600_000) };
}
