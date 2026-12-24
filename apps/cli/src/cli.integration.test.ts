import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { RunningProcess } from "./testing/runningProcess";

const CODE_PATTERN = /^(\d+-[a-z]+-[a-z]+)$/m;

let server: RunningProcess;
let siteURL: string;
let sendFolder: string;
let receiveFolder: string;

beforeAll(async () => {
  server = new RunningProcess("apps/server/src/index.ts", [], { environment: { PUBLIC_ORIGIN: "http://localhost", PORT: "0", DATABASE_PATH: ":memory:", OWNER_PASSWORD: "a password for tests" } });
  siteURL = `http://localhost:${await server.waitForOutput(/"port":(\d+)/)}`;
});

afterAll(() => server.stop());

beforeEach(async () => {
  sendFolder = await mkdtemp(path.join(tmpdir(), "drop-send-"));
  receiveFolder = await mkdtemp(path.join(tmpdir(), "drop-receive-"));
});

afterEach(async () => {
  await rm(sendFolder, { recursive: true });
  await rm(receiveFolder, { recursive: true });
});

function runDrop(folder: string, ...commandLine: string[]): RunningProcess {
  return new RunningProcess("apps/cli/src/index.ts", commandLine, { folder, environment: { DROP_SERVER: siteURL } });
}

test("files cross whole, keep the files already there, and both sides print the same hash", async () => {
  const big = randomBytes(20_000_000);
  await writeFile(path.join(sendFolder, "big.bin"), big);
  await writeFile(path.join(sendFolder, "empty.txt"), "");
  await writeFile(path.join(receiveFolder, "big.bin"), "already here");

  const sender = runDrop(sendFolder, "send", "big.bin", "empty.txt");
  const code = await sender.waitForOutput(CODE_PATTERN);
  const receiver = runDrop(receiveFolder, "receive", `${siteURL}/#${code}`, "--yes");
  expect([await sender.waitForExit(), await receiver.waitForExit()]).toEqual([0, 0]);

  expect((await readdir(receiveFolder)).sort()).toEqual(["big (2).bin", "big.bin", "empty.txt"]);
  expect((await readFile(path.join(receiveFolder, "big (2).bin"))).equals(big)).toBe(true);
  await expect(readFile(path.join(receiveFolder, "big.bin"), "utf8")).resolves.toBe("already here");

  const hash = createHash("sha256").update(big).digest("hex");
  expect(sender.output).toContain(`${hash}  big.bin\n`);
  expect(receiver.output).toContain(`${hash}  big (2).bin\n`);
}, 30_000);

test("Ctrl-C part way through removes the unfinished file, and the other side is told", async () => {
  await writeFile(path.join(sendFolder, "big.bin"), randomBytes(300_000_000));
  const sender = runDrop(sendFolder, "send", "big.bin");
  const receiver = runDrop(receiveFolder, "receive", await sender.waitForOutput(CODE_PATTERN), "--yes");
  await expect.poll(() => readdir(receiveFolder), { timeout: 10_000 }).toHaveLength(1);

  receiver.interrupt();
  expect([await sender.waitForExit(), await receiver.waitForExit()]).toEqual([1, 1]);
  expect(receiver.errorOutput).toContain("Cancelled.");
  expect(sender.errorOutput).toContain("The other side cancelled.");
  await expect(readdir(receiveFolder)).resolves.toEqual([]);
}, 30_000);

test("receive with no terminal stops before it uses up the code", async () => {
  await writeFile(path.join(sendFolder, "a.txt"), "hello");
  const sender = runDrop(sendFolder, "send", "a.txt");
  const code = await sender.waitForOutput(CODE_PATTERN);

  const refused = runDrop(receiveFolder, "receive", code);
  await expect(refused.waitForExit()).resolves.toBe(1);
  expect(refused.errorOutput).toContain("--yes");

  const accepted = runDrop(receiveFolder, "receive", code, "--yes");
  await expect(accepted.waitForExit()).resolves.toBe(0);
  await expect(sender.waitForExit()).resolves.toBe(0);
}, 30_000);
