import type { Page } from "@playwright/test";
import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;

function createFiles(count: number) {
  return Array.from({ length: count }, (_, index) => ({ name: `file ${index}.txt`, mimeType: "text/plain", buffer: Buffer.from("hello") }));
}

/** How far the page itself can scroll. */
function scrollRoom(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
}

test("a screen that fits a small phone doesn't scroll", async ({ ownerPage, openBrowser }) => {
  const size = { width: 360, height: 640 };
  await ownerPage.setViewportSize(size);
  await ownerPage.goto("/");
  await expect(ownerPage.getByRole("button", { name: "Show a code" })).toBeVisible();
  expect(await scrollRoom(ownerPage)).toBe(0);

  await ownerPage.getByLabel("Choose files").setInputFiles(createFiles(3));
  const code = await ownerPage.getByText(CODE_PATTERN).innerText();
  expect(await scrollRoom(ownerPage)).toBe(0);

  const [page] = (await openBrowser()).pages() as [Page];
  await page.setViewportSize(size);
  await page.goto("/");
  await expect(page.getByLabel("Code")).toBeVisible();
  expect(await scrollRoom(page)).toBe(0);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByRole("button", { name: "Accept" })).toBeInViewport();
  expect(await scrollRoom(page)).toBe(0);
});

test("every file of a long list can be reached on a small phone, and the buttons stay", async ({ ownerPage }) => {
  await ownerPage.setViewportSize({ width: 360, height: 640 });
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles(createFiles(20));
  await expect(ownerPage.getByText(CODE_PATTERN)).toBeVisible();
  await ownerPage.getByText("file 19.txt").scrollIntoViewIfNeeded();
  await expect(ownerPage.getByText("file 19.txt")).toBeInViewport();
  await expect(ownerPage.getByRole("button", { name: "Cancel" })).toBeInViewport();
});
