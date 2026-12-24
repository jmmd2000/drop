import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { configSchema, loadConfig } from "./config";

describe("loadConfig", () => {
  test("names every setting with a problem", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PUBLIC_ORIGIN[^]*PORT/);
  });

  test("keeps only the origin of the public address", () => {
    expect(loadConfig({ PUBLIC_ORIGIN: "https://drop.example.com/some/page" }).PUBLIC_ORIGIN).toBe("https://drop.example.com");
  });
});

test(".env.example lists every setting, with its real default", () => {
  const example = readFileSync(path.resolve(import.meta.dirname, "../../../.env.example"), "utf8");
  const listed = new Map(Array.from(example.matchAll(/^(?:# )?([A-Z_]+)=(.*)$/gm), match => [match[1], match[2]]));
  expect([...listed.keys()].sort()).toEqual(Object.keys(configSchema.shape).sort());

  const defaults = loadConfig({ PUBLIC_ORIGIN: listed.get("PUBLIC_ORIGIN") });
  expect(loadConfig(Object.fromEntries(listed))).toEqual(defaults);
});
