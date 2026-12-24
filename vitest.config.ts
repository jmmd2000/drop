import { configDefaults, defineConfig } from "vitest/config";

const integrationTests = "src/**/*.integration.test.ts";

const nodeTests = {
  include: ["src/**/*.test.ts"],
  exclude: [...configDefaults.exclude, integrationTests],
  expect: { requireAssertions: true },
  environment: "node",
};

export default defineConfig({
  test: {
    reporters: ["dot"],
    projects: [
      { test: { ...nodeTests, name: "protocol-unit", root: "packages/protocol" } },
      { test: { ...nodeTests, name: "server-unit", root: "apps/server" } },
      { test: { ...nodeTests, name: "cli-unit", root: "apps/cli" } },
      { test: { ...nodeTests, name: "server-integration", root: "apps/server", include: [integrationTests], exclude: configDefaults.exclude, setupFiles: ["src/testing/silenceLogs.ts"] } },
    ],
  },
});
