import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { OWNER_PASSWORD, SITE_URL } from "./site";
import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;

/** Every test shares one server, so each invite needs a name of its own. */
function uniqueName(name: string): string {
  return `${name} ${randomUUID()}`;
}

/** Makes an invite on the owner's page, and gives its link. */
async function createInvite(ownerPage: Page, { name, sends }: { name: string; sends: number }): Promise<string> {
  await ownerPage.goto("/settings");
  await ownerPage.getByLabel("Name").fill(name);
  await ownerPage.getByLabel("Sends").fill(String(sends));
  await ownerPage.getByRole("button", { name: "Create" }).click();
  const link = ownerPage.getByRole("region", { name: "New link" }).getByText(`${SITE_URL}/invite#`);
  await expect(link).toBeVisible();
  return link.innerText();
}

test("the owner signs in, and out again", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("You need an invite to send.")).toBeVisible();
  await expect(page.getByLabel("Choose files")).toHaveCount(0);

  await page.getByRole("link", { name: "sign in", exact: true }).click();
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong password.");
  await page.getByLabel("Password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("Choose files")).toBeAttached();

  await page.getByRole("link", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You need an invite to send.")).toBeVisible();
});

test("a guest opens an invite, sends, and sees how many sends are left", async ({ ownerPage, openBrowser, commandLine }) => {
  const name = uniqueName("Sam");
  const link = await createInvite(ownerPage, { name, sends: 1 });
  const [guestPage] = (await openBrowser()).pages() as [Page];
  await guestPage.goto(link);
  await expect(guestPage.getByText("1 send left, up to 5.0 GB each")).toBeVisible();
  expect(guestPage.url()).toBe(`${SITE_URL}/`);
  await expect(guestPage.getByRole("link", { name: "Settings" })).toHaveCount(0);

  await guestPage.getByLabel("Choose files").setInputFiles([{ name: "a.txt", mimeType: "", buffer: Buffer.from("hello") }]);
  commandLine.run(["receive", await guestPage.getByText(CODE_PATTERN).innerText(), "--yes"]);
  await expect(guestPage.getByRole("region", { name: "Send" }).getByRole("heading")).toHaveText("Sent");
  await guestPage.getByRole("button", { name: "Send more" }).click();
  await expect(guestPage.getByText("Your invite has no sends left.")).toBeVisible();

  await ownerPage.reload();
  await expect(ownerPage.getByRole("listitem").filter({ hasText: name })).toContainText("1 of 1 sends used");
});

test("the owner revokes an invite, and its guest is told why it no longer works", async ({ ownerPage, openBrowser }) => {
  const name = uniqueName("Alex");
  const link = await createInvite(ownerPage, { name, sends: 3 });
  const [guestPage] = (await openBrowser()).pages() as [Page];
  await guestPage.goto(link);
  await guestPage.getByLabel("Choose files").setInputFiles([{ name: "a.txt", mimeType: "", buffer: Buffer.from("hello") }]);
  await expect(guestPage.getByText(CODE_PATTERN)).toBeVisible();

  const row = ownerPage.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: "Revoke" }).click();
  await row.getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(row).toContainText("Revoked");
  await expect(row.getByRole("button")).toHaveCount(0);

  await expect(guestPage.getByText("Your invite has been ended.").first()).toBeVisible();
  await guestPage.goto(link);
  await expect(guestPage.getByRole("alert")).toHaveText("This invite has been ended. Ask for a new one.");
});

test("a link's secret is shown once, and a broken link says so", async ({ ownerPage, page }) => {
  const name = uniqueName("Robin");
  const link = await createInvite(ownerPage, { name, sends: 3 });
  await ownerPage.reload();
  await expect(ownerPage.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  await expect(ownerPage.getByText("/invite#")).toHaveCount(0);

  await page.goto(`${link}x`);
  await expect(page.getByRole("alert")).toContainText("This invite link isn't right.");
});

test("a stranger can't see the settings", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("to change the settings.")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveCount(0);
});

test("limits that can't be used are not saved, and the page says why", async ({ ownerPage }) => {
  await ownerPage.goto("/settings/transfers");
  let saveCount = 0;
  ownerPage.on("request", request => {
    if (request.method() === "PUT") saveCount += 1;
  });
  await ownerPage.getByLabel("Size limit per transfer").fill("5000");
  await ownerPage.getByLabel("Speed limit per transfer").fill("");
  await ownerPage.getByLabel("Daily limit per IP address").fill("300");
  await ownerPage.getByRole("button", { name: "Save" }).click();
  await expect(ownerPage.getByLabel("Size limit per transfer")).toHaveAccessibleDescription(/1,000/);
  await expect(ownerPage.getByLabel("Speed limit per transfer")).toHaveAccessibleDescription(/83/);
  await expect(ownerPage.getByLabel("Daily limit per IP address")).toHaveAccessibleDescription(/daily limit for everyone/);
  expect(saveCount).toBe(0);
});

test("each number in the chart can be reached with the keyboard", async ({ ownerPage }) => {
  await ownerPage.goto("/settings/stats");
  await ownerPage.getByRole("button", { name: "7 days" }).click();
  const chart = ownerPage.getByRole("slider", { name: "Data sent each day" });
  await expect(chart).toHaveAttribute("aria-valuemax", "6");
  await chart.focus();
  await ownerPage.keyboard.press("ArrowRight");
  await expect(chart).toHaveAttribute("aria-valuenow", "6");
  await ownerPage.keyboard.press("ArrowLeft");
  await expect(chart).toHaveAttribute("aria-valuenow", "5");
  await ownerPage.keyboard.press("Home");
  await expect(chart).toHaveAttribute("aria-valuetext", /: 0 B$/);
});
