import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import * as Sentry from "@sentry/node";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadConfig } from "./config";
import { startErrorReporting } from "./errorReporting";
import { OWNER_PASSWORD, startTestApp, type TestApp } from "./testing/startTestApp";
import "./testing/silenceLogs";

let errorService: Server;
let received: string[];
let app: TestApp;

beforeEach(async () => {
  received = [];
  errorService = createServer((request, response) => {
    void text(request).then(body => {
      received.push(body);
      response.end("{}");
    });
  });
  errorService.listen(0, "127.0.0.1");
  await once(errorService, "listening");
  app = await startTestApp({ TRUSTED_PROXIES: "1" });
});

afterEach(async () => {
  await Sentry.close();
  await app.stop();
  errorService.close();
});

test("a failed request is reported without anything about the client", async () => {
  const { port } = errorService.address() as AddressInfo;
  startErrorReporting(loadConfig({ PUBLIC_ORIGIN: "http://localhost", OWNER_PASSWORD, SENTRY_DSN: `http://key@127.0.0.1:${port}/1` }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(app.access.invites, "list").mockImplementation(() => {
    throw new Error("the disk is full");
  });

  const response = await fetch(`http://localhost:${app.port}/api/invites?room=1234`, {
    headers: { authorization: `Bearer ${app.ownerToken}`, "x-forwarded-for": "203.0.113.7", "user-agent": "a certain browser" },
  });
  expect(response.status).toBe(500);
  await Sentry.flush(2000);

  const report = received.join("\n");
  expect(report).toContain("the disk is full");
  for (const secret of ["203.0.113.7", "a certain browser", "room=1234", app.ownerToken, "server_name", '"request"', '"user"']) {
    expect(report).not.toContain(secret);
  }
});
