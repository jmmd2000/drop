import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { RunningProcess } from "./testing/runningProcess";

const CODE_PATTERN = /^(\d+-[a-z]+-[a-z]+)$/m;

const OWNER_PASSWORD = "a password for tests";

let server: RunningProcess;
let siteURL: string;
let configFolder: string;
let sendFolder: string;
let receiveFolder: string;

/** The server has to know its public address before it starts, so it can't pick a free port by itself. */
async function findFreePort(): Promise<string> {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return String(port);
}

beforeAll(async () => {
  const port = await findFreePort();
  siteURL = `http://localhost:${port}`;
  server = new RunningProcess("apps/server/src/index.ts", [], { environment: { PUBLIC_ORIGIN: siteURL, PORT: port, DATABASE_PATH: ":memory:", OWNER_PASSWORD } });
  await server.waitForOutput(/"event":"(started)"/);
  configFolder = await mkdtemp(path.join(tmpdir(), "drop-config-"));
});

afterAll(async () => {
  await server.stop();
  await rm(configFolder, { recursive: true });
});

beforeEach(async () => {
  await expect(runLogin(OWNER_PASSWORD).waitForExit()).resolves.toBe(0);
  sendFolder = await mkdtemp(path.join(tmpdir(), "drop-send-"));
  receiveFolder = await mkdtemp(path.join(tmpdir(), "drop-receive-"));
});

afterEach(async () => {
  await rm(sendFolder, { recursive: true });
  await rm(receiveFolder, { recursive: true });
});

/** Runs the tool in a folder. It uses the site that it's signed in to. */
function runDrop(folder: string, ...commandLine: string[]): RunningProcess {
  return new RunningProcess("apps/cli/src/index.ts", commandLine, { folder, environment: { XDG_CONFIG_HOME: configFolder } });
}

function runLogin(password: string): RunningProcess {
  return new RunningProcess("apps/cli/src/index.ts", ["login", "--server", siteURL], { environment: { XDG_CONFIG_HOME: configFolder }, input: `${password}\n` });
}

test("a wrong password signs nobody in, and sending needs a sign-in", async () => {
  await expect(runDrop(sendFolder, "logout").waitForExit()).resolves.toBe(0);
  const login = runLogin("not the password");
  await expect(login.waitForExit()).resolves.toBe(1);
  expect(login.errorOutput).toContain("wrong password");

  await writeFile(path.join(sendFolder, "a.txt"), "hello");
  const sender = runDrop(sendFolder, "send", "a.txt", "--server", siteURL);
  await expect(sender.waitForExit()).resolves.toBe(1);
  expect(sender.errorOutput).toContain("drop login");
});

test("logging out everywhere ends the sign-in on another computer", async () => {
  const otherConfig = await mkdtemp(path.join(tmpdir(), "drop-config-"));
  await cp(configFolder, otherConfig, { recursive: true });
  await expect(runDrop(sendFolder, "logout", "--everywhere").waitForExit()).resolves.toBe(0);

  await writeFile(path.join(sendFolder, "a.txt"), "hello");
  const other = new RunningProcess("apps/cli/src/index.ts", ["send", "a.txt"], { folder: sendFolder, environment: { XDG_CONFIG_HOME: otherConfig } });
  await expect(other.waitForExit()).resolves.toBe(1);
  expect(other.errorOutput).toContain("drop login");
  await rm(otherConfig, { recursive: true });
});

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

// Node can't send Ctrl-C to another program on Windows. It ends the program at once.
test.skipIf(process.platform === "win32")(
  "Ctrl-C part way through removes the unfinished file, and the other side is told",
  async () => {
    await writeFile(path.join(sendFolder, "big.bin"), randomBytes(300_000_000));
    const sender = runDrop(sendFolder, "send", "big.bin");
    const receiver = runDrop(receiveFolder, "receive", await sender.waitForOutput(CODE_PATTERN), "--yes");
    await expect.poll(() => readdir(receiveFolder), { timeout: 10_000 }).toHaveLength(1);

    receiver.interrupt();
    expect([await sender.waitForExit(), await receiver.waitForExit()]).toEqual([1, 1]);
    expect(receiver.errorOutput).toContain("Cancelled.");
    expect(sender.errorOutput).toContain("The other side cancelled.");
    await expect(readdir(receiveFolder)).resolves.toEqual([]);
  },
  30_000
);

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

test("someone who isn't signed in sends to a request, and the code for one direction explains itself in the other", async () => {
  const strangerConfig = await mkdtemp(path.join(tmpdir(), "drop-config-"));
  const runAsStranger = (...commandLine: string[]) => new RunningProcess("apps/cli/src/index.ts", commandLine, { folder: sendFolder, environment: { XDG_CONFIG_HOME: strangerConfig } });
  await writeFile(path.join(sendFolder, "a.txt"), "hello");

  const asker = runDrop(receiveFolder, "request", "--yes");
  const code = await asker.waitForOutput(CODE_PATTERN);
  const wrongWay = runAsStranger("receive", `${siteURL}/#${code}`, "--yes");
  await expect(wrongWay.waitForExit()).resolves.toBe(1);
  expect(wrongWay.errorOutput).toContain("drop send --to");

  const sender = runAsStranger("send", "a.txt", "--to", `${siteURL}/#${code}`);
  expect([await sender.waitForExit(), await asker.waitForExit()]).toEqual([0, 0]);
  await expect(readFile(path.join(receiveFolder, "a.txt"), "utf8")).resolves.toBe("hello");
  await rm(strangerConfig, { recursive: true });
}, 30_000);
