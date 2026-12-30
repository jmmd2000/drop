import path from "node:path";
import { defineConfig } from "@playwright/test";
import { OWNER_PASSWORD, SITE_URL, SLOW_SITE_URL } from "./site";

const isCI = Boolean(process.env.CI);
const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function startSite(siteURL: string) {
  return {
    command: "node apps/server/dist/server.js",
    cwd: REPO_ROOT,
    url: `${siteURL}/api/health`,
    env: {
      PORT: new URL(siteURL).port,
      PUBLIC_ORIGIN: siteURL,
      OWNER_PASSWORD,
      DATABASE_PATH: ":memory:",
      // Every test comes from the same address.
      MAX_CONNECTIONS_PER_ADDRESS: "1000",
      CLAIMS_PER_MINUTE_PER_ADDRESS: "1000",
      JOINS_PER_MINUTE_PER_ADDRESS: "1000",
      JOINS_PER_MINUTE: "1000",
    },
  };
}

export default defineConfig({
  testDir: ".",
  globalSetup: "./slowDownSite.ts",
  outputDir: "../test-results",
  fullyParallel: true,
  // One test can run three browsers, and a CI machine has four processors.
  workers: isCI ? 2 : 4,
  // These only decide how long a failure takes. A busy machine needs more than the usual 5 and 30 seconds.
  expect: { timeout: 15_000 },
  timeout: 90_000,
  reporter: "line",
  // Firefox sometimes hangs under Playwright before it opens a page.
  retries: isCI ? 2 : 0,
  use: { baseURL: SITE_URL, navigationTimeout: 20_000 },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: [startSite(SITE_URL), startSite(SLOW_SITE_URL)],
});
