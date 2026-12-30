import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Download, Page } from "@playwright/test";
import { PNG } from "pngjs";
import type { CommandLine } from "./commandLine";
import { OWNER_PASSWORD } from "./site";
import { dropFiles, expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;

function receivePanel(page: Page) {
  const panel = page.getByRole("region", { name: "Receive" });
  return {
    stage: panel.getByRole("heading"),
    async enterCode(code: string): Promise<void> {
      await panel.getByLabel("Code").fill(code);
      await panel.getByRole("button", { name: "Receive", exact: true }).click();
    },
    press: (name: string) => panel.getByRole("button", { name, exact: true }).click(),
    async save(name: string): Promise<Buffer> {
      const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: `Save ${name}` }).click()]);
      expect(download.suggestedFilename()).toBe(name);
      return readFile(await download.path());
    },
  };
}

/** Sends files from the command line, and gives the code. */
async function sendFromCommandLine(commandLine: CommandLine, files: Record<string, Buffer>): Promise<string> {
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(commandLine.folder, name), content);
  }
  commandLine.run(["login"], `${OWNER_PASSWORD}\n`);
  expect(await commandLine.waitForExit()).toBe(0);
  commandLine.run(["send", ...Object.keys(files)]);
  await expect.poll(() => commandLine.output).toMatch(/^\d+-[a-z]+-[a-z]+\n/);
  return commandLine.output.trim();
}

/** Lists the files in private storage, folder by folder. A folder can be removed while this looks at it. */
function listStoredFiles(page: Page): Promise<string[][]> {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const received = await root.getDirectoryHandle("received", { create: true });
    const folders: string[][] = [];
    for await (const folder of received.values()) {
      try {
        const names: string[] = [];
        for await (const name of (folder as FileSystemDirectoryHandle).keys()) names.push(name);
        folders.push(names);
      } catch {
        continue;
      }
    }
    return folders;
  });
}

test("files from the command line can be accepted and saved with no account", async ({ page, commandLine }) => {
  const files = { "photo.jpg": randomBytes(3_000_000), "empty.txt": Buffer.alloc(0) };
  const code = await sendFromCommandLine(commandLine, files);
  await page.goto("/");
  const panel = receivePanel(page);
  await panel.enterCode(code.replaceAll("-", " ").toUpperCase());

  await expect(panel.stage).toHaveText("Accept these files?");
  await expect(page.getByRole("listitem").filter({ hasText: "photo.jpg" })).toContainText("3.0 MB");
  expect(await listStoredFiles(page)).toEqual([]);

  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  expect(await commandLine.waitForExit()).toBe(0);
  expect((await panel.save("photo.jpg")).equals(files["photo.jpg"])).toBe(true);
  expect((await panel.save("empty.txt")).length).toBe(0);
});

test("a file goes from one browser to another", async ({ ownerPage, openBrowser }) => {
  const content = randomBytes(2_000_000);
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles([{ name: "from-browser.bin", mimeType: "", buffer: content }]);
  const code = await ownerPage.getByText(CODE_PATTERN).innerText();

  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto("/");
  const panel = receivePanel(page);
  await panel.enterCode(code);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await expect(ownerPage.getByRole("region", { name: "Send" }).getByRole("heading")).toHaveText("Sent");
  expect((await panel.save("from-browser.bin")).equals(content)).toBe(true);
});

test("a declined offer moves nothing, and the sender hears it", async ({ page, commandLine }) => {
  const code = await sendFromCommandLine(commandLine, { "a.txt": Buffer.from("hello") });
  await page.goto("/");
  const panel = receivePanel(page);
  await panel.enterCode(code);
  await panel.press("Decline");
  await expect(panel.stage).toHaveText("Declined");
  expect(await commandLine.waitForExit()).toBe(1);
  expect(commandLine.errorOutput).toContain("declined");
  expect(await listStoredFiles(page)).toEqual([]);
});

test("a code with a mistake in it is caught before it's used", async ({ page }) => {
  await page.goto("/");
  const panel = receivePanel(page);
  const alert = page.getByRole("region", { name: "Receive" }).getByRole("alert");
  await panel.enterCode("75-rib");
  await expect(alert).toContainText("a number and two words");
  await panel.enterCode("76-rib-security");
  await expect(alert).toContainText("number has a mistake");
  await panel.enterCode("75-rib-securty");
  await expect(alert).toContainText('"securty"');
});

test("a file that is already complete can be saved after a later one fails", async ({ page, commandLine }) => {
  const first = randomBytes(1_000_000);
  const code = await sendFromCommandLine(commandLine, { "first.bin": first, "second.bin": Buffer.alloc(200_000_000) });
  await page.goto("/");
  const panel = receivePanel(page);
  await panel.enterCode(code);
  await panel.press("Accept");
  await expect(page.getByRole("button", { name: "Save first.bin" })).toBeVisible();
  commandLine.interrupt();

  await expect(panel.stage).toHaveText("1 of 2 arrived");
  await expect(page.getByText("The other person cancelled.", { exact: true })).toBeVisible();
  expect((await panel.save("first.bin")).equals(first)).toBe(true);
  await expect(page.getByRole("button", { name: "Save second.bin" })).toHaveCount(0);
  expect(await listStoredFiles(page)).toEqual([[expect.any(String)]]);
});

test("a second tab leaves the first one's files alone, and clears them once the first has closed", async ({ context, page, commandLine }) => {
  const content = randomBytes(1_000_000);
  const code = await sendFromCommandLine(commandLine, { "a.bin": content });
  await page.goto("/");
  const panel = receivePanel(page);
  await panel.enterCode(code);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");

  // Opened by the page, because Firefox under Playwright can lose track of a new tab that is sent somewhere at once.
  const [secondTab] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => void window.open("/"))]);
  await expect(secondTab.getByLabel("Code")).toBeVisible();
  await secondTab.waitForTimeout(300);
  expect(await listStoredFiles(secondTab)).toHaveLength(1);
  expect((await panel.save("a.bin")).equals(content)).toBe(true);

  await page.close();
  await secondTab.reload();
  await expect.poll(() => listStoredFiles(secondTab)).toEqual([]);
});

test("Receive more keeps the files, and Clear deletes them after a question", async ({ page, commandLine }) => {
  const earlier = randomBytes(1000);
  const later = randomBytes(2000);
  const panel = receivePanel(page);
  await page.goto(`/#${await sendFromCommandLine(commandLine, { "a.bin": earlier })}`);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await panel.press("Receive more");

  await panel.enterCode(await sendFromCommandLine(commandLine, { "b.bin": later }));
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  expect((await panel.save("a.bin")).equals(earlier)).toBe(true);
  expect((await panel.save("b.bin")).equals(later)).toBe(true);

  await panel.press("Receive more");
  await panel.press("Clear");
  await page.getByRole("group").getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(0);
  await expect.poll(() => listStoredFiles(page)).toEqual([]);
});

test("after a break the files that arrived stay, and the missing ones leave the list only when a new offer is accepted", async ({ page, commandLine }) => {
  const first = randomBytes(1_000_000);
  const panel = receivePanel(page);
  const rowFor = (name: string) => page.getByRole("listitem").filter({ hasText: name });
  await page.goto(`/#${await sendFromCommandLine(commandLine, { "first.bin": first, "second.bin": Buffer.alloc(200_000_000) })}`);
  await panel.press("Accept");
  await expect(page.getByRole("button", { name: "Save first.bin" })).toBeVisible();
  commandLine.interrupt();
  await expect(panel.stage).toHaveText("1 of 2 arrived");

  await panel.enterCode(await sendFromCommandLine(commandLine, { "third.bin": first }));
  await panel.press("Decline");
  await expect(panel.stage).toHaveText("Declined");
  await expect(rowFor("second.bin")).toBeVisible();
  await panel.press("Receive more");

  await panel.enterCode(await sendFromCommandLine(commandLine, { "fourth.bin": first }));
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await expect(page.getByRole("listitem")).toHaveCount(2);
  expect((await panel.save("first.bin")).equals(first)).toBe(true);
});

test("a code link works on a page with a finished receive or send", async ({ ownerPage, openBrowser, commandLine }) => {
  const [page] = (await openBrowser()).pages() as [Page];
  const panel = receivePanel(page);
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles([{ name: "a.bin", mimeType: "", buffer: Buffer.alloc(5000) }]);
  await page.goto(`/#${await ownerPage.getByText(CODE_PATTERN).innerText()}`);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await expect(ownerPage.getByRole("heading", { name: "Sent" })).toBeVisible();

  for (const openPage of [page, ownerPage]) {
    const code = await sendFromCommandLine(commandLine, { "b.bin": Buffer.alloc(3000) });
    await openPage.evaluate(hash => (location.href = `/#${hash}`), code);
    await receivePanel(openPage).press("Decline");
    await expect(receivePanel(openPage).stage).toHaveText("Declined");
    expect(await commandLine.waitForExit()).toBe(1);
  }
});

test("files that were saved can be cleared to make space for an offer", async ({ page, commandLine }) => {
  await page.addInitScript(() => {
    StorageManager.prototype.estimate = async () => {
      return { quota: 10_000, usage: Object.hasOwn(window, "isFull") ? 9000 : 0 };
    };
  });
  const panel = receivePanel(page);
  await page.goto(`/#${await sendFromCommandLine(commandLine, { "saved.bin": Buffer.alloc(3000), "unsaved.bin": Buffer.alloc(3000) })}`);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await panel.save("saved.bin");
  await page.evaluate(() => Object.assign(window, { isFull: true }));
  await panel.press("Receive more");
  await panel.enterCode(await sendFromCommandLine(commandLine, { "next.bin": Buffer.alloc(3000) }));
  await expect(panel.stage).toHaveText("Not enough space");
  await page.evaluate(() => Reflect.deleteProperty(window, "isFull"));
  await panel.press("Clear saved files");
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await expect(page.getByRole("listitem")).toHaveText([/next\.bin/, /unsaved\.bin/]);
  await expect.poll(async () => (await listStoredFiles(page)).flat()).toHaveLength(2);
});

test("the browser asks before a page with files that are not saved reloads", async ({ page, commandLine }) => {
  const panel = receivePanel(page);
  await page.goto("/");
  await panel.enterCode(await sendFromCommandLine(commandLine, { "a.bin": Buffer.alloc(3000) }));
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  const questions: string[] = [];
  page.on("dialog", dialog => {
    questions.push(dialog.type());
    void dialog.accept();
  });
  await page.reload();
  expect(questions).toEqual(["beforeunload"]);
  await page.reload();
  expect(questions).toHaveLength(1);
});

test("files that are dropped on the page during a receive are not sent", async ({ ownerPage, commandLine }) => {
  const code = await sendFromCommandLine(commandLine, { "a.txt": Buffer.from("hello") });
  await ownerPage.goto(`/#${code}`);
  const panel = receivePanel(ownerPage);
  await expect(panel.stage).toHaveText("Accept these files?");
  await dropFiles(ownerPage, 1);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await panel.press("Receive more");
  await expect(ownerPage.getByLabel("Choose files")).toBeAttached();
});

test("every file can be saved with one press, and one that is saved already is left out", async ({ page, commandLine }) => {
  const files = { "a.bin": randomBytes(200_000), "b.bin": randomBytes(1000), "c.bin": randomBytes(300_000) };
  const code = await sendFromCommandLine(commandLine, files);
  await page.goto(`/#${code}`);
  const panel = receivePanel(page);
  await panel.press("Accept");
  await expect(panel.stage).toHaveText("Received");
  await panel.save("b.bin");

  const downloads: Download[] = [];
  page.on("download", download => downloads.push(download));
  await panel.press("Save all");
  await expect(page.getByRole("button", { name: /^Saved / })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Save all" })).toHaveCount(0);
  await expect.poll(() => downloads.map(download => download.suggestedFilename())).toEqual(["a.bin", "c.bin"]);
  for (const download of downloads) {
    const content = files[download.suggestedFilename() as keyof typeof files];
    expect((await readFile(await download.path())).equals(content)).toBe(true);
  }
});

test("a photo has a preview once this device has it, and a broken one keeps its icon", async ({ ownerPage, openBrowser }) => {
  const photo = new PNG({ width: 300, height: 200 });
  photo.data.fill(200);
  const files = [
    { name: "photo.png", mimeType: "image/png", buffer: PNG.sync.write(photo) },
    { name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") },
  ];
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles(files);
  const rowFor = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
  await expect(rowFor(ownerPage, "photo.png").locator("canvas")).toBeVisible();
  await expect(rowFor(ownerPage, "broken.jpg").locator("canvas")).toBeHidden();

  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto(`/#${await ownerPage.getByText(CODE_PATTERN).innerText()}`);
  const panel = receivePanel(page);
  await expect(panel.stage).toHaveText("Accept these files?");
  await expect(rowFor(page, "photo.png").locator("canvas")).toBeHidden();
  await panel.press("Accept");
  await expect(rowFor(page, "photo.png").locator("canvas")).toBeVisible();
  await expect(rowFor(page, "broken.jpg").locator("canvas")).toBeHidden();
});
