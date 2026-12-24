import { startApp, type RunningApp } from "../app";
import { loadConfig } from "../config";

/** Starts a real server on a free port, with settings that a test can replace. */
export function startTestApp(settings: Record<string, string | undefined> = {}): Promise<RunningApp> {
  return startApp(loadConfig({ PUBLIC_ORIGIN: "http://localhost", PORT: "0", DATABASE_PATH: ":memory:", ...settings }));
}
