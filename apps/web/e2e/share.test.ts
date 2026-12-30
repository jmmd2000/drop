import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { SITE_URL } from "./site";
import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;
const CONTENT = randomBytes(300_000);
const FILES = [
  { name: "photo one.jpg", mimeType: "image/jpeg", buffer: CONTENT },
  { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("video") },
];

test.skip(({ browserName }) => browserName !== "chromium", "Only Chrome on Android shares files with a site");

/** Posts files to the site from outside it, which is what Android's share menu does. */
async function share(page: Page, files = FILES): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto("about:blank");
  await page.setContent(`<form action="${SITE_URL}/share" method="post" enctype="multipart/form-data"><input type="file" name="files" multiple><button>Share</button></form>`);
  await page.locator("input").setInputFiles(files);
  await page.getByRole("button", { name: "Share" }).click();
  await page.waitForURL(`${SITE_URL}/**`);
}

/** How many files the browser still keeps from a share. */
function countKeptFiles(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const opening = indexedDB.open("shared", 1);
        opening.onerror = () => reject(opening.error ?? new Error("The database didn't open"));
        opening.onsuccess = () => {
          const reading = opening.result.transaction("files").objectStore("files").get("latest");
          reading.onsuccess = () => {
            opening.result.close();
            resolve((reading.result as File[] | undefined)?.length ?? 0);
          };
        };
      })
  );
}

test("shared files never reach the server as they are, and go only after a press of Send", async ({ ownerPage, commandLine }) => {
  const answering = ownerPage.waitForResponse(response => response.request().method() === "POST");
  await share(ownerPage);
  expect((await answering).fromServiceWorker()).toBe(true);
  await expect(ownerPage.getByRole("region", { name: "Send" }).getByRole("heading")).toHaveText("Send these files?");
  await expect(ownerPage.getByRole("listitem")).toHaveCount(2);
  await expect(ownerPage.getByText(CODE_PATTERN)).toHaveCount(0);

  await ownerPage.getByRole("button", { name: "Send", exact: true }).click();
  commandLine.run(["receive", await ownerPage.getByText(CODE_PATTERN).innerText(), "--yes"]);
  expect(await commandLine.waitForExit()).toBe(0);
  expect((await readFile(path.join(commandLine.folder, "photo one.jpg"))).equals(CONTENT)).toBe(true);
  expect(await readFile(path.join(commandLine.folder, "clip.mp4"), "utf8")).toBe("video");
});

test("a cancel leaves nothing behind, and neither does a reload", async ({ ownerPage }) => {
  await share(ownerPage);
  await ownerPage.getByRole("button", { name: "Cancel" }).click();
  await expect(ownerPage.getByLabel("Choose files")).toBeAttached();
  expect(await countKeptFiles(ownerPage)).toBe(0);

  await share(ownerPage);
  await expect(ownerPage.getByRole("button", { name: "Send", exact: true })).toBeVisible();
  await ownerPage.reload();
  await expect(ownerPage.getByLabel("Choose files")).toBeAttached();
});

test("someone who can't send is told so, and the files are gone", async ({ page }) => {
  await share(page);
  await expect(page.getByRole("heading", { name: "These files can't be sent" })).toBeVisible();
  await expect(page.getByText("You need an invite to send.")).toBeVisible();
  expect(await countKeptFiles(page)).toBe(0);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
});

test("files that were shared and never looked at are removed when the site opens", async ({ page }) => {
  await share(page);
  await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open("shared", 1);
        opening.onsuccess = () => {
          const transaction = opening.result.transaction("files", "readwrite");
          transaction.objectStore("files").put([new File(["old"], "old.txt")], "latest");
          transaction.oncomplete = () => {
            opening.result.close();
            resolve();
          };
          transaction.onabort = () => reject(transaction.error ?? new Error("Not saved"));
        };
      })
  );
  expect(await countKeptFiles(page)).toBe(1);
  await page.goto("/");
  await expect(page.getByLabel("Code")).toBeVisible();
  expect(await countKeptFiles(page)).toBe(0);
});

test("files that don't fit on the device are refused", async ({ ownerPage }) => {
  const session = await ownerPage.context().newCDPSession(ownerPage);
  await session.send("Storage.overrideQuotaForOrigin", { origin: SITE_URL, quotaSize: 100_000 });
  await share(ownerPage);
  await expect(ownerPage.getByText("They don't fit on this device.")).toBeVisible();
  expect(await countKeptFiles(ownerPage)).toBe(0);
});
