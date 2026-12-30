import { networkInterfaces } from "node:os";
import type { Page } from "@playwright/test";
import { SITE_URL } from "./site";
import { expect, test } from "./test";

/** Makes a real code, which waits for someone to join. */
async function sendFile(ownerPage: Page): Promise<string> {
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles([{ name: "a.bin", mimeType: "", buffer: Buffer.alloc(5000) }]);
  return ownerPage.getByText(/^\d+-[a-z]+-[a-z]+$/).innerText();
}

test("a code link goes straight to the offer, and the address bar loses the code at once", async ({ ownerPage, openBrowser }) => {
  const code = await sendFile(ownerPage);
  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto(`/#${code}`);
  await expect(page.getByRole("heading", { name: "Accept these files?" })).toBeVisible();
  expect(page.url()).toBe(`${SITE_URL}/`);
});

test("a code link works in a tab that already has the site open", async ({ ownerPage, openBrowser }) => {
  const code = await sendFile(ownerPage);
  const [page] = (await openBrowser()).pages() as [Page];
  await page.goto("/");
  await expect(page.getByLabel("Code")).toBeVisible();
  await page.evaluate(hash => (location.href = `/#${hash}`), code);
  await expect(page.getByRole("heading", { name: "Accept these files?" })).toBeVisible();
  await expect.poll(() => page.url()).toBe(`${SITE_URL}/`);
});

test("a code link with a mistake in it says what is wrong", async ({ page }) => {
  await page.goto("/#75-rib-securty");
  await expect(page.getByLabel("Code")).toHaveValue("75-rib-securty");
  await expect(page.getByRole("alert")).toContainText('"securty"');
});

test("a code link that is opened during a send leaves the send alone", async ({ ownerPage }) => {
  const code = await sendFile(ownerPage);
  await ownerPage.evaluate(() => (location.href = "/#75-rib-security"));
  await expect.poll(() => ownerPage.url()).toBe(`${SITE_URL}/`);
  await expect(ownerPage.getByText(code)).toBeVisible();
});

test("an offer that is bigger than the space on the device can't be accepted", async ({ ownerPage, openBrowser }) => {
  const code = await sendFile(ownerPage);
  const receiver = await openBrowser();
  await receiver.addInitScript(() => {
    // WebKit can throw away the object at navigator.storage and make a new one, which would lose a change made to it.
    StorageManager.prototype.estimate = async () => ({ quota: 10_000, usage: 6000 });
  });
  const page = receiver.pages()[0] ?? (await receiver.newPage());
  await page.goto(`/#${code}`);
  await expect(page.getByRole("heading", { name: "Not enough space" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(ownerPage.getByText("The other person said no.", { exact: true })).toBeVisible();
});

test("a private window that can't save says so, and the code still works", async ({ ownerPage, openBrowser }) => {
  const code = await sendFile(ownerPage);
  const [page] = (await openBrowser()).pages() as [Page];
  await page.addInitScript(() => {
    StorageManager.prototype.getDirectory = () => Promise.reject(new DOMException("Not allowed", "SecurityError"));
  });
  await page.goto(`/#${code}`);
  await expect(page.getByText("This private window can't save files.")).toBeVisible();
  await expect(page.getByLabel("Code")).toHaveCount(0);
  await expect(ownerPage.getByText(code)).toBeVisible();
});

test("an address that isn't secure says that it needs to be", async ({ page }) => {
  const addresses = Object.values(networkInterfaces()).flatMap(entries => entries ?? []);
  const ownAddress = addresses.find(entry => entry.family === "IPv4" && !entry.internal)?.address;
  test.skip(!ownAddress, "This computer has no network address");
  await page.goto(`http://${ownAddress}:${new URL(SITE_URL).port}/`);
  await expect(page.getByRole("heading", { name: "Drop needs a secure address" })).toBeVisible();
  await expect(page.getByLabel("Code")).toHaveCount(0);
});
