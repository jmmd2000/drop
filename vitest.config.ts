import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    reporters: ["dot"],
    projects: [
      {
        test: {
          name: "protocol-unit",
          root: "packages/protocol",
          include: ["src/**/*.test.ts"],
          expect: { requireAssertions: true },
          environment: "node",
        },
      },
    ],
  },
});
