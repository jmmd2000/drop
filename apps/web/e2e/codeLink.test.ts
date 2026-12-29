import { networkInterfaces } from "node:os";
import { SITE_URL } from "./site";
import { expect, test } from "./test";

test("a code link fills in the code, and the address bar loses it at once", async ({ page }) => {
  await page.goto("/#75-rib-security");
  await expect(page.getByLabel("Code")).toHaveValue("75-rib-security");
  expect(page.url()).toBe(`${SITE_URL}/`);
});

test("a second code link works in a tab that already has the site open", async ({ page }) => {
  await page.goto("/#75-rib-security");
  await expect(page.getByLabel("Code")).toHaveValue("75-rib-security");
  await page.evaluate(() => (location.href = "/#18-zoo-abandon"));
  await expect(page.getByLabel("Code")).toHaveValue("18-zoo-abandon");
  await expect.poll(() => page.url()).toBe(`${SITE_URL}/`);
});

test("a code link that is opened while the page shows Send brings up Receive", async ({ ownerPage }) => {
  await ownerPage.goto("/");
  await expect(ownerPage.getByLabel("Choose files")).toBeAttached();
  await expect(ownerPage.getByLabel("Code")).toBeHidden();
  await ownerPage.evaluate(() => (location.href = "/#18-zoo-abandon"));
  await expect(ownerPage.getByLabel("Code")).toBeVisible();
  await expect(ownerPage.getByLabel("Code")).toHaveValue("18-zoo-abandon");
});

test("an offer that is bigger than the space on the device can't be accepted", async ({ ownerPage, openBrowser }) => {
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles([{ name: "a.bin", mimeType: "", buffer: Buffer.alloc(5000) }]);
  const code = await ownerPage.getByText(/^\d+-[a-z]+-[a-z]+$/).innerText();

  const receiver = await openBrowser();
  await receiver.addInitScript(() => {
    navigator.storage.estimate = async () => ({ quota: 10_000, usage: 6000 });
  });
  const page = receiver.pages()[0] ?? (await receiver.newPage());
  await page.goto(`/#${code}`);
  await page.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByText("There isn't enough space")).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(ownerPage.getByText("The other person said no.", { exact: true })).toBeVisible();
});

test("a private window that can't save says so before a code is used", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.storage.getDirectory = () => Promise.reject(new DOMException("Not allowed", "SecurityError"));
  });
  await page.goto("/#75-rib-security");
  await expect(page.getByText("This private window can't save files.")).toBeVisible();
  await expect(page.getByLabel("Code")).toHaveCount(0);
});

test("an address that isn't secure says that it needs to be", async ({ page }) => {
  const addresses = Object.values(networkInterfaces()).flatMap(entries => entries ?? []);
  const ownAddress = addresses.find(entry => entry.family === "IPv4" && !entry.internal)?.address;
  test.skip(!ownAddress, "This computer has no network address");
  await page.goto(`http://${ownAddress}:${new URL(SITE_URL).port}/`);
  await expect(page.getByText("Drop needs a secure address.")).toBeVisible();
  await expect(page.getByLabel("Code")).toHaveCount(0);
});
