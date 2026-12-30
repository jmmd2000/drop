import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Stats } from "@drop/protocol/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openDatabase } from "../store/database";
import { TotalsStore } from "../store/totalsStore";
import { UsageStore } from "../store/usageStore";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";
import { dayOf } from "./day";

const ONE_DAY_MS = 86_400_000;
const daysAgo = (count: number): string => dayOf(Date.now() - count * ONE_DAY_MS);

let folder: string;
let app: TestApp;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "drop-data-"));
  const databasePath = path.join(folder, "drop.sqlite");
  const database = openDatabase(databasePath);
  for (const day of [daysAgo(6), daysAgo(7)]) {
    new UsageStore(database).addBytes(day, 1000);
    new TotalsStore(database).add([
      { day, name: "finished", amount: 2 },
      { day, name: "movedBytes", amount: 1000 },
      { day, name: "movingMs", amount: 500 },
    ]);
  }
  database.close();
  app = await startTestApp({ DATABASE_PATH: databasePath });
});

afterEach(async () => {
  await app.stop();
  await rm(folder, { recursive: true });
});

function getStats(query: string, token = app.ownerToken): Promise<Response> {
  return fetch(`http://localhost:${app.port}/api/stats${query}`, { headers: { authorization: `Bearer ${token}` } });
}

test("only the owner gets them, and only for a range that the page has", async () => {
  expect((await getStats("?days=7", "made.up")).status).toBe(401);
  for (const query of ["", "?days=8", "?days=7.5", "?days=all"]) {
    expect((await getStats(query)).status).toBe(400);
  }
});

test("a range has every day up to now, with quiet days as zero, and nothing from before it", async () => {
  const { sender, receiver } = await TestClient.connectPair(app);
  sender.socket.send(Buffer.alloc(300));
  await expect.poll(() => receiver.binaryMessages.length).toBe(1);
  sender.sendJSON({ type: "report", outcome: "declined" });
  sender.socket.close();
  await expect.poll(() => app.hub.counts.connections).toBe(0);

  const stats = (await (await getStats("?days=7")).json()) as Stats;
  expect(stats.days).toEqual([6, 5, 4, 3, 2, 1, 0].map(count => ({ day: daysAgo(count), bytes: { 6: 1000, 0: 300 }[count] ?? 0 })));
  expect(stats.counts).toMatchObject({ finished: 2, declined: 1, cancelled: 0 });

  const longer = (await (await getStats("?days=30")).json()) as Stats;
  expect(longer.counts.finished).toBe(4);
});

test("the average speed is over the time that data moved, and there is none when nothing did", async () => {
  const stats = (await (await getStats("?days=7")).json()) as Stats;
  expect(stats.averageBytesPerSecond).toBe(2000);
  await app.stop();
  app = await startTestApp();
  expect(((await (await getStats("?days=7")).json()) as Stats).averageBytesPerSecond).toBeNull();
});
