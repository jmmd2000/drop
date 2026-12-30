import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { OWNER_PASSWORD, SLOW_SITE_URL } from "./site";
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

test.describe("after a break", () => {
  test.use({ siteURL: SLOW_SITE_URL });

  const PHOTOS = [
    { name: "one.bin", mimeType: "", buffer: randomBytes(1000) },
    { name: "two.bin", mimeType: "", buffer: randomBytes(1000) },
    { name: "film.bin", mimeType: "", buffer: Buffer.alloc(6_000_000) },
    { name: "four.bin", mimeType: "", buffer: randomBytes(1000) },
  ];

  /** A phone sends files to the code on the owner's page, and the owner cancels during the third one. */
  async function breakSendToOwner(ownerPage: Page, page: Page): Promise<void> {
    await ownerPage.goto("/");
    await page.goto(`/#${await standingCode(ownerPage).innerText()}`);
    await page.getByLabel("Choose files").setInputFiles(PHOTOS);
    await ownerPage.getByRole("button", { name: "Accept" }).click();
    // The small files are far under a megabyte, so a megabyte is part of the large one.
    await expect(ownerPage.getByText(/^[\d.]+ MB of 6\.0 MB/)).toBeVisible();
    await ownerPage.getByRole("button", { name: "Cancel" }).click();
    await expect(ownerPage.getByRole("heading", { name: "2 of 4 arrived" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "2 of 4 arrived" })).toBeVisible();
  }

  test("the phone sends only the missing files to a new code, and a code that doesn't work costs nothing", async ({ ownerPage, openBrowser }) => {
    const [page] = (await openBrowser()).pages() as [Page];
    await breakSendToOwner(ownerPage, page);
    const field = page.getByRole("textbox", { name: "Code for the missing 2" });
    const send = page.getByRole("button", { name: "Send", exact: true });

    await field.fill("75-rib-securty");
    await send.click();
    await expect(page.getByRole("alert").filter({ hasText: '"securty"' })).toBeVisible();
    await field.fill("75-rib-security");
    await send.click();
    await expect(page.getByText("Nobody is waiting with that code.").first()).toBeVisible();

    await ownerPage.getByRole("button", { name: "Show a new code" }).click();
    await field.fill(await standingCode(ownerPage).innerText());
    await send.click();
    await expect(ownerPage.getByRole("listitem")).toHaveText([/film\.bin/, /four\.bin/]);
    await ownerPage.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByText("2 sent now, 2 arrived earlier").first()).toBeVisible();
    await expect(ownerPage.getByRole("button", { name: /^Save .+\.bin$/ })).toHaveCount(4);
  });

  test("a link with a new code sends the missing files, and asks first when they were for a code from this page", async ({ ownerPage, openBrowser }) => {
    const [page] = (await openBrowser()).pages() as [Page];
    await breakSendToOwner(ownerPage, page);
    await ownerPage.getByRole("button", { name: "Show a new code" }).click();
    const newCode = await standingCode(ownerPage).innerText();
    await page.evaluate(hash => (location.href = `/#${hash}`), newCode);
    await expect(ownerPage.getByRole("listitem")).toHaveText([/film\.bin/, /four\.bin/]);
    await ownerPage.getByRole("button", { name: "Decline" }).click();
    await expect(page.getByRole("listitem")).toHaveCount(4);

    const other = await openBrowser();
    await other.request.post("/api/sign-in", { headers: { origin: SLOW_SITE_URL }, data: { password: OWNER_PASSWORD, client: "browser" } });
    const otherPage = other.pages()[0] ?? (await other.newPage());
    await otherPage.goto("/");
    await otherPage.getByLabel("Choose files").setInputFiles([FILE]);
    await expect(otherPage.getByText(CODE_PATTERN)).toBeVisible();
    await otherPage.getByRole("button", { name: "Cancel" }).click();
    await expect(otherPage.getByRole("heading", { name: "Not sent" })).toBeVisible();
    await ownerPage.getByRole("button", { name: "Receive more" }).click();
    const standing = await standingCode(ownerPage).innerText();
    await otherPage.evaluate(hash => (location.href = `/#${hash}`), standing);
    await expect(otherPage.getByRole("heading", { name: "Send these files to the other device?" })).toBeVisible();
    await otherPage.getByRole("button", { name: "Send", exact: true }).click();
    await expect(ownerPage.getByRole("listitem")).toHaveText([/photo\.bin/]);
  });
});
