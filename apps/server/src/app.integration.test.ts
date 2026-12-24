import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { WebSocket } from "ws";
import { startApp, type RunningApp } from "./app";
import { loadConfig } from "./config";

const PUBLIC_ORIGIN = "https://drop.example.com";
let app: RunningApp;

beforeEach(async () => {
  app = await startApp(loadConfig({ PUBLIC_ORIGIN, PORT: "0" }));
});

afterEach(() => app.stop());

describe("the API", () => {
  test("answers a health check with the version", async () => {
    const response = await fetch(`http://localhost:${app.port}/api/health`);
    expect(await response.json()).toEqual({ status: "ok", version: expect.stringMatching(/^\d+\.\d+\.\d+$/) });
  });

  test("refuses a body over the size limit", async () => {
    const response = await fetch(`http://localhost:${app.port}/api/anything`, { method: "POST", body: "x".repeat(16 * 1024 + 1) });
    expect(response.status).toBe(413);
  });
});

describe("the relay socket", () => {
  test("opens for a client with no origin, and for the site's own pages", async () => {
    for (const options of [{}, { origin: PUBLIC_ORIGIN }]) {
      const socket = new WebSocket(`ws://localhost:${app.port}/ws`, options);
      await once(socket, "open");
      expect(socket.readyState).toBe(WebSocket.OPEN);
    }
    await expect.poll(() => app.hub.counts.connections).toBe(2);
  });

  test("refuses a page from another site", async () => {
    const socket = new WebSocket(`ws://localhost:${app.port}/ws`, { origin: "https://evil.example.com" });
    const [error] = (await once(socket, "error")) as [Error];
    expect(error.message).toContain("403");
    expect(app.hub.counts.connections).toBe(0);
  });
});
