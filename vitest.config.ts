import { configDefaults, defineConfig } from "vitest/config";

const integrationTests = "src/**/*.integration.test.ts";

const nodeTests = {
  include: ["src/**/*.test.ts"],
  exclude: [...configDefaults.exclude, integrationTests],
  expect: { requireAssertions: true },
  environment: "node",
};

const nodeIntegrationTests = { ...nodeTests, include: [integrationTests], exclude: configDefaults.exclude };

export default defineConfig({
  test: {
    reporters: ["dot"],
    projects: [
      { test: { ...nodeTests, name: "protocol-unit", root: "packages/protocol" } },
      { test: { ...nodeTests, name: "server-unit", root: "apps/server" } },
      { test: { ...nodeTests, name: "cli-unit", root: "apps/cli" } },
      {
        test: {
          ...nodeIntegrationTests,
          name: "server-integration",
          root: "apps/server",
          setupFiles: ["src/testing/silenceLogs.ts"],
          // The server waits a second for a client to say how its transfer ended before it closes the connection.
          expect: { ...nodeTests.expect, poll: { timeout: 3000 } },
        },
      },
      // Every test here starts several programs, and each one can take five seconds to start on Windows.
      { test: { ...nodeIntegrationTests, name: "cli-integration", root: "apps/cli", testTimeout: 60_000, hookTimeout: 60_000 } },
    ],
  },
});
