import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startTestApp, type TestApp } from "./testing/startTestApp";

const PAGE = "<!doctype html><title>Drop</title>";
let folder: string;
let app: TestApp;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-site-"));
  await mkdir(path.join(folder, "assets"));
  await writeFile(path.join(folder, "index.html"), PAGE);
  await writeFile(path.join(folder, "robots.txt"), "User-agent: *");
  await writeFile(path.join(folder, "assets/index-abc.js"), "export {};");
  app = await startTestApp({ SITE_PATH: folder });
});

afterAll(async () => {
  await app.stop();
  await rm(folder, { recursive: true });
});

function get(address: string): Promise<Response> {
  return fetch(`http://localhost:${app.port}${address}`);
}

test.each(["/", "/settings", "/anything/else"])("%s is the site's page, with a policy that allows nothing inline", async address => {
  const response = await get(address);
  expect(await response.text()).toBe(PAGE);
  const policy = response.headers.get("content-security-policy") ?? "";
  expect(policy).toContain("default-src 'none'");
  expect(policy).not.toContain("unsafe");
  expect(response.headers.get("cache-control")).toBe("no-cache");
});

test("a built file is kept for a year, and a missing one is a 404 and not the page", async () => {
  const found = await get("/assets/index-abc.js");
  expect(found.headers.get("content-type")).toContain("javascript");
  expect(found.headers.get("cache-control")).toContain("immutable");
  expect((await get("/assets/index-old.js")).status).toBe(404);
});

test("other files are served as they are", async () => {
  expect(await (await get("/robots.txt")).text()).toBe("User-agent: *");
});

test("a mistyped API path is a 404 and not the page", async () => {
  const response = await get("/api/typo");
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "notFound" });
});

test.each(["/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json"])("nothing outside the site's folder is served: %s", async address => {
  const body = await (await get(address)).text();
  expect(body).not.toContain("version");
});

test("a share that reaches the server is sent back to the page, and is never read", async () => {
  const response = await fetch(`http://localhost:${app.port}/share`, { method: "POST", body: "a file", redirect: "manual" });
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/share");
});
