import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile, truncate } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import type { CommandLine } from "./commandLine";
import { SITE_URL, SLOW_SITE_URL } from "./site";
import { dropFiles, expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;

function sendStage(page: Page) {
  return page.getByRole("region", { name: "Send" }).getByRole("heading");
}

/** Picks files, and gives the code that the page shows. */
async function pickFiles(page: Page, filePaths: string[]): Promise<string> {
  await page.goto("/");
  await page.getByLabel("Choose files").setInputFiles(filePaths);
  const code = page.getByText(CODE_PATTERN);
  await expect(code).toBeVisible();
  return code.innerText();
}

test("files that are sent from the page arrive whole at the command line", async ({ ownerPage, commandLine }) => {
  const content = randomBytes(5_000_000);
  const sentPath = path.join(commandLine.folder, "sent.bin");
  await writeFile(sentPath, content);

  commandLine.run(["receive", await pickFiles(ownerPage, [sentPath]), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sent");
  expect(await commandLine.waitForExit()).toBe(0);
  expect((await readFile(path.join(commandLine.folder, "sent (2).bin"))).equals(content)).toBe(true);
});

test("the page stays responsive during a large file, and cancelling it tells the other side", async ({ ownerPage, commandLine }) => {
  const largePath = path.join(commandLine.folder, "large.bin");
  // An empty file of this size takes no space, so tests that run at the same time aren't slowed down.
  await writeFile(largePath, "");
  await truncate(largePath, 400_000_000);
  commandLine.run(["receive", await pickFiles(ownerPage, [largePath]), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sending");

  // Times a second's worth of short waits. Work on the page itself would make one of them long, every time this is tried.
  const measureLongestPause = (): Promise<number> =>
    ownerPage.evaluate(async () => {
      const stopAt = performance.now() + 1000;
      let longest = 0;
      while (performance.now() < stopAt) {
        const startedAt = performance.now();
        await new Promise(resolve => setTimeout(resolve, 0));
        longest = Math.max(longest, performance.now() - startedAt);
      }
      return longest;
    });
  await expect.poll(measureLongestPause).toBeLessThan(200);

  await ownerPage.getByRole("button", { name: "Cancel" }).click();
  await expect(sendStage(ownerPage)).toHaveText("Not sent");
  await expect(ownerPage.getByText("You cancelled.", { exact: true })).toBeVisible();
  expect(await commandLine.waitForExit()).toBe(1);
  expect(commandLine.errorOutput).toContain("The other side cancelled.");
});

test("the screen stays on during a transfer, and not after it", async ({ ownerPage, commandLine }) => {
  // No engine here has a screen to keep on, so this stands in for the browser's part of it.
  await ownerPage.addInitScript(() => {
    const state = { held: 0 };
    Object.assign(window, { wakeLockState: state });
    const request = async () => {
      state.held += 1;
      return { release: async () => void (state.held -= 1) };
    };
    Object.defineProperty(navigator, "wakeLock", { value: { request } });
  });
  const heldLocks = () => ownerPage.evaluate(() => (window as unknown as { wakeLockState: { held: number } }).wakeLockState.held);

  const filePath = path.join(commandLine.folder, "small.txt");
  await writeFile(filePath, "hello");
  const code = await pickFiles(ownerPage, [filePath]);
  expect(await heldLocks()).toBe(1);
  commandLine.run(["receive", code, "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sent");
  expect(await heldLocks()).toBe(0);
});

test("files can be dropped on the page, and too many files are refused before a code is made", async ({ ownerPage }) => {
  await ownerPage.goto("/");
  await expect(ownerPage.getByLabel("Choose files")).toBeAttached();

  await dropFiles(ownerPage, 51);
  await expect(ownerPage.getByRole("region", { name: "Send" }).getByRole("alert")).toHaveText("There are more than 50 files.");
  await dropFiles(ownerPage, 2);
  await expect(ownerPage.getByText(CODE_PATTERN)).toBeVisible();
  await expect(ownerPage.getByRole("listitem")).toHaveCount(2);
});

test("a cancel by the other side says so, and another send starts without a reload", async ({ ownerPage, commandLine }) => {
  const largePath = path.join(commandLine.folder, "large.bin");
  // An empty file of this size takes no space, so tests that run at the same time aren't slowed down.
  await writeFile(largePath, "");
  await truncate(largePath, 400_000_000);
  commandLine.run(["receive", await pickFiles(ownerPage, [largePath]), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sending");
  await expect(ownerPage.getByText(/ of 400\.0 MB/)).toBeVisible();
  await expect(ownerPage).toHaveTitle(/^\d+% \| Drop$/);
  commandLine.interrupt();
  await expect(ownerPage.getByText("The other person cancelled.", { exact: true })).toBeVisible();

  await ownerPage.evaluate(() => Object.assign(window, { isSamePage: true }));
  await ownerPage.getByRole("button", { name: "Send others" }).click();
  await ownerPage.getByLabel("Choose files").setInputFiles([{ name: "next.txt", mimeType: "text/plain", buffer: Buffer.from("next") }]);
  commandLine.run(["receive", await ownerPage.getByText(CODE_PATTERN).innerText(), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sent");
  expect(await ownerPage.evaluate(() => "isSamePage" in window)).toBe(true);
});

test("the QR code opens the site with the code in the link, and the time left counts down", async ({ ownerPage, commandLine }) => {
  const filePath = path.join(commandLine.folder, "small.txt");
  await writeFile(filePath, "hello");
  const code = await pickFiles(ownerPage, [filePath]);
  await expect(ownerPage.getByRole("timer")).toHaveText(/^9:5\d$/);

  const image = await ownerPage.getByRole("img", { name: "QR code" }).screenshot();
  const { data, width, height } = PNG.sync.read(image);
  expect(jsQR(new Uint8ClampedArray(data), width, height)?.data).toBe(`${SITE_URL}/#${code}`);
});

test("a send that failed can be sent again with the same files", async ({ ownerPage, commandLine }) => {
  const filePath = path.join(commandLine.folder, "small.txt");
  await writeFile(filePath, "hello");
  const firstCode = await pickFiles(ownerPage, [filePath]);
  await ownerPage.getByRole("button", { name: "Cancel" }).click();
  await expect(sendStage(ownerPage)).toHaveText("Not sent");
  await ownerPage.getByRole("button", { name: "Send again" }).click();
  const code = ownerPage.getByText(CODE_PATTERN);
  await expect(code).not.toHaveText(firstCode);
  commandLine.run(["receive", await code.innerText(), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sent");
  expect(await commandLine.waitForExit()).toBe(0);
  expect(await readFile(path.join(commandLine.folder, "small (2).txt"), "utf8")).toBe("hello");
});

test("a receiver that freezes is reported, and so is one that disconnects", async ({ ownerPage, commandLine }) => {
  test.slow();
  const largePath = path.join(commandLine.folder, "large.bin");
  // An empty file of this size takes no space, so tests that run at the same time aren't slowed down.
  await writeFile(largePath, "");
  await truncate(largePath, 400_000_000);
  commandLine.run(["receive", await pickFiles(ownerPage, [largePath]), "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("Sending");
  await expect(ownerPage.getByText(/ of 400\.0 MB/)).toBeVisible();

  commandLine.freeze();
  await expect(sendStage(ownerPage)).toHaveText("The other device has stopped responding", { timeout: 20_000 });
  commandLine.unfreeze();
  await expect(sendStage(ownerPage)).toHaveText("Sending");

  commandLine.kill();
  await expect(ownerPage.getByText("The other device disconnected. Start again with a new code.", { exact: true })).toBeVisible();
});

test.describe("after a break", () => {
  test.use({ siteURL: SLOW_SITE_URL });

  /** Has two small files arrive and breaks off in the third, with a fourth to go. */
  async function breakInThirdFile(ownerPage: Page, commandLine: CommandLine): Promise<void> {
    const filePaths = ["one.txt", "two.txt", "large.bin", "four.txt"].map(name => path.join(commandLine.folder, name));
    for (const filePath of filePaths) await writeFile(filePath, path.basename(filePath));
    await truncate(path.join(commandLine.folder, "large.bin"), 6_000_000);
    commandLine.run(["receive", await pickFiles(ownerPage, filePaths), "--yes"]);
    // The small files are far under a megabyte, so a megabyte is part of the large one.
    await expect(ownerPage.getByText(/^[\d.]+ MB of 6\.0 MB/)).toBeVisible();
    commandLine.kill();
    await expect(sendStage(ownerPage)).toHaveText("2 of 4 arrived");
  }

  test("only the missing files go, and the code for them is for typing", async ({ ownerPage, commandLine }) => {
    await breakInThirdFile(ownerPage, commandLine);
    await ownerPage.getByRole("button", { name: "Send the missing 2" }).click();
    const code = await ownerPage.getByText(CODE_PATTERN).innerText();
    await expect(ownerPage.getByRole("img", { name: "QR code" })).toHaveCount(0);
    await expect(ownerPage.getByRole("button", { name: "Copy link" })).toHaveCount(0);

    commandLine.run(["receive", code, "--yes"]);
    await expect(sendStage(ownerPage)).toHaveText("Sent");
    await expect(ownerPage.getByText("2 sent now, 2 arrived earlier").first()).toBeVisible();
    expect(await commandLine.waitForExit()).toBe(0);
    expect(commandLine.output.trim().split("\n")).toEqual([expect.stringContaining("large (2).bin"), expect.stringContaining("four (2).txt")]);

    await ownerPage.getByRole("button", { name: "Send all 4" }).click();
    await expect(ownerPage.getByRole("img", { name: "QR code" })).toBeVisible();
  });

  test("a second break keeps what arrived in both tries", async ({ ownerPage, commandLine }) => {
    await breakInThirdFile(ownerPage, commandLine);
    await ownerPage.getByRole("button", { name: "Send the missing 2" }).click();
    await expect(ownerPage.getByText(CODE_PATTERN)).toBeVisible();
    await ownerPage.getByRole("button", { name: "Cancel" }).click();
    await expect(sendStage(ownerPage)).toHaveText("2 of 4 arrived");
    await expect(ownerPage.getByRole("button", { name: "Send the missing 2" })).toBeVisible();
  });
});

test("a file that changed is named, and the ones after it go without it", async ({ ownerPage, commandLine }) => {
  const filePaths = ["one.txt", "changed.txt", "three.txt"].map(name => path.join(commandLine.folder, name));
  for (const filePath of filePaths) await writeFile(filePath, "hello");
  const code = await pickFiles(ownerPage, filePaths);
  await rm(path.join(commandLine.folder, "changed.txt"));
  commandLine.run(["receive", code, "--yes"]);
  await expect(sendStage(ownerPage)).toHaveText("1 of 3 arrived");
  await expect(ownerPage.getByText(/^changed\.txt (can't be read|changed after you picked it)\.$/).first()).toBeVisible();

  await ownerPage.getByRole("button", { name: "Send the other file" }).click();
  commandLine.run(["receive", await ownerPage.getByText(CODE_PATTERN).innerText(), "--yes"]);
  await expect(ownerPage.getByText("1 sent now, 1 arrived earlier, 1 left out").first()).toBeVisible();
});

test("a folder arrives as one zip with everything in it", async ({ ownerPage, commandLine }) => {
  const folder = path.join(commandLine.folder, "Photos");
  const photo = randomBytes(700_000);
  await mkdir(path.join(folder, "2026"), { recursive: true });
  await writeFile(path.join(folder, "a.txt"), "hello");
  await writeFile(path.join(folder, "2026", "photo.bin"), photo);

  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose a folder").setInputFiles(folder);
  await expect(ownerPage.getByRole("listitem")).toContainText("Photos.zip");
  commandLine.run(["receive", await ownerPage.getByText(CODE_PATTERN).innerText(), "--yes"]);
  expect(await commandLine.waitForExit()).toBe(0);

  const zip = await readFile(path.join(commandLine.folder, "Photos.zip"));
  expect(zip.includes("Photos/a.txt")).toBe(true);
  expect(zip.includes("Photos/2026/photo.bin")).toBe(true);
  expect(zip.includes(photo)).toBe(true);
});
