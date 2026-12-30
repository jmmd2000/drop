import path from "node:path";
import { defineConfig } from "@playwright/test";
import { OWNER_PASSWORD, SITE_URL } from "./site";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

export default defineConfig({
  testDir: ".",
  outputDir: "../test-results",
  fullyParallel: true,
  workers: 4,
  reporter: "line",
  // A browser sometimes hangs before it opens a page on a busy CI machine.
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: SITE_URL },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "node apps/server/dist/server.js",
    cwd: REPO_ROOT,
    url: `${SITE_URL}/api/health`,
    env: {
      PORT: new URL(SITE_URL).port,
      PUBLIC_ORIGIN: SITE_URL,
      OWNER_PASSWORD,
      DATABASE_PATH: ":memory:",
      // Every test comes from the same address.
      MAX_CONNECTIONS_PER_ADDRESS: "1000",
      CLAIMS_PER_MINUTE_PER_ADDRESS: "1000",
      JOINS_PER_MINUTE_PER_ADDRESS: "1000",
      JOINS_PER_MINUTE: "1000",
    },
  },
});
