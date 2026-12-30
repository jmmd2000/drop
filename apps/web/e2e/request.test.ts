import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;
const CONTENT = randomBytes(1_000_000);
const FILE = { name: "photo.bin", mimeType: "", buffer: CONTENT };

/** The code on the owner's start page, which is for sending files to it. */
function standingCode(ownerPage: Page) {
  return ownerPage.getByRole("region", { name: "Receive" }).getByText(CODE_PATTERN);
}

async function acceptAndCheck(ownerPage: Page): Promise<void> {
  const panel = ownerPage.getByRole("region", { name: "Receive" });
  await expect(panel.getByRole("heading")).toHaveText("Accept these files?");
  await expect(ownerPage).toHaveTitle("Accept? | Drop");
  await panel.getByRole("button", { name: "Accept" }).click();
  await expect(panel.getByRole("heading")).toHaveText("Received");
  const [download] = await Promise.all([ownerPage.waitForEvent("download"), panel.getByRole("button", { name: "Save photo.bin" }).click()]);
  expect((await readFile(await download.path())).equals(CONTENT)).toBe(true);
}

test("someone who scans the code on the owner's page sends straight to it, and the page then has a new code", async ({ ownerPage, openBrowser }) => {
  await ownerPage.goto("/");
  const code = await standingCode(ownerPage).innerText();
  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto(`/#${code}`);
  await expect(page.getByRole("heading", { name: "Send to the other device" })).toBeVisible();
  await page.getByLabel("Choose files").setInputFiles([FILE]);
  await acceptAndCheck(ownerPage);

  const sent = page.getByRole("region", { name: "Send" });
  await expect(sent.getByRole("heading")).toHaveText("Sent");
  await sent.getByRole("button", { name: "Close" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  await ownerPage.getByRole("button", { name: "Receive more" }).click();
  await expect(standingCode(ownerPage)).not.toHaveText(code);
});

test("typing the code does the same, and leaving without sending keeps it working", async ({ ownerPage, openBrowser }) => {
  await ownerPage.goto("/");
  const code = await standingCode(ownerPage).innerText();
  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto("/");
  for (const isLast of [false, true]) {
    await page.getByLabel("Code").fill(code.replaceAll("-", " "));
    await page.getByRole("button", { name: "Receive" }).click();
    await expect(page.getByRole("heading", { name: "Send to the other device" })).toBeVisible();
    if (!isLast) await page.getByRole("button", { name: "Cancel" }).click();
  }
  await page.getByLabel("Choose files").setInputFiles([FILE]);
  await acceptAndCheck(ownerPage);
});

test("on a phone the owner asks for a code, and it ends when they cancel", async ({ ownerPage, openBrowser }) => {
  await ownerPage.setViewportSize({ width: 390, height: 800 });
  await ownerPage.goto("/");
  await expect(ownerPage.getByRole("button", { name: "Show a code" })).toBeVisible();
  await expect(standingCode(ownerPage)).toHaveCount(0);
  await ownerPage.getByRole("button", { name: "Show a code" }).click();
  const code = await standingCode(ownerPage).innerText();
  await ownerPage.getByRole("button", { name: "Cancel" }).click();

  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto(`/#${code}`);
  await expect(page.getByText("Nobody is waiting with that code.").first()).toBeVisible();
});

test("the owner's code goes away during a send", async ({ ownerPage, openBrowser }) => {
  await ownerPage.goto("/");
  const code = await standingCode(ownerPage).innerText();
  await ownerPage.getByLabel("Choose files").setInputFiles([FILE]);
  await expect(ownerPage.getByRole("region", { name: "Send" }).getByText(CODE_PATTERN)).not.toHaveText(code);
  await expect(ownerPage.getByText(code)).toHaveCount(0);

  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto(`/#${code}`);
  await expect(page.getByText("Nobody is waiting with that code.").first()).toBeVisible();
});
