import path from "node:path";
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig, includeIgnoreFile } from "eslint/config";
import globals from "globals";
import ts from "typescript-eslint";

const gitignorePath = path.resolve(import.meta.dirname, ".gitignore");

function forbidImports(files, folders, ignores = []) {
  const patterns = folders.map(folder => ({ regex: `(^|/)${folder}(/|$)`, message: `This file can't import from ${folder}.` }));
  return { files, ignores, rules: { "no-restricted-imports": ["error", { patterns }] } };
}

export default defineConfig(
  includeIgnoreFile(gitignorePath),
  js.configs.recommended,
  ts.configs.recommended,
  prettier,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // TypeScript already catches undefined variables, and this rule gives false positives on TS types.
      // See https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
      "no-undef": "off",
    },
  },
  {
    // Type-aware linting for everything TypeScript
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      // A forgotten await fails silently: the error is lost and the request carries on.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // A switch over a union must handle every member, so adding a new one flags every switch to update.
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    rules: {
      eqeqeq: "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  // The protocol package has three layers: session uses crypto, and crypto uses format. The server's entry point is only format.
  forbidImports(["packages/protocol/src/format/**", "packages/protocol/src/server.ts"], ["crypto", "session"]),
  forbidImports(["packages/protocol/src/crypto/**"], ["session"]),
  // The server never encrypts or decrypts anything. Its tests use a real client.
  forbidImports(["apps/server/src/**"], ["@drop/protocol/client"], ["**/*.test.ts"]),
  forbidImports(["apps/cli/src/**"], ["@drop/protocol/server"])
);
