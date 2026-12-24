import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { configSchema, loadConfig } from "./config";

/** Docker Compose reads these, and the server never sees them. */
const COMPOSE_SETTINGS = ["DROP_VERSION", "HOST_PORT"];
const OWNER_PASSWORD = "a password for tests";

describe("loadConfig", () => {
  test("names every setting with a problem", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PUBLIC_ORIGIN[^]*PORT/);
  });

  test("keeps only the origin of the public address", () => {
    expect(loadConfig({ PUBLIC_ORIGIN: "https://drop.example.com/some/page", OWNER_PASSWORD }).PUBLIC_ORIGIN).toBe("https://drop.example.com");
  });
});

test(".env.example lists every setting, with its real default", () => {
  const example = readFileSync(path.resolve(import.meta.dirname, "../../../.env.example"), "utf8");
  const listed = new Map(Array.from(example.matchAll(/^(?:# )?([A-Z_]+)=(.*)$/gm), match => [match[1], match[2]]));
  const settings = [...Object.keys(configSchema.shape), ...COMPOSE_SETTINGS];
  expect([...listed.keys()].sort()).toEqual(settings.sort());

  const required = { PUBLIC_ORIGIN: listed.get("PUBLIC_ORIGIN"), OWNER_PASSWORD };
  expect(loadConfig({ ...Object.fromEntries(listed), ...required })).toEqual(loadConfig(required));
});
