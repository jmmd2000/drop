import type { Page } from "@playwright/test";
import { expect, test } from "./test";

function pageColour(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

test("the page follows the device until a theme is picked, and then keeps it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/sign-in");
  const light = await pageColour(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => pageColour(page)).not.toBe(light);

  await page.getByRole("button", { name: "Light theme" }).click();
  expect(await pageColour(page)).toBe(light);
  await page.reload();
  await expect(page.getByRole("button", { name: "Dark theme" })).toBeVisible();
  expect(await pageColour(page)).toBe(light);
});

test("the browser's own bars follow a picked theme", async ({ page }) => {
  const barColours = (): Promise<string[]> =>
    page.locator('meta[name="theme-color"]').evaluateAll(metas => metas.filter(meta => matchMedia((meta as HTMLMetaElement).media).matches).map(meta => (meta as HTMLMetaElement).content));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/sign-in");
  expect(await barColours()).toEqual(["#eef0f4"]);
  await page.getByRole("button", { name: "Dark theme" }).click();
  expect(await barColours()).toEqual(["#0b0e14"]);
});

test("a saved theme is set before the page is drawn", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Dark theme" }).click();
  // Without the app's own script, only what runs before the first paint is left.
  await page.route("**/assets/*.js", route => route.abort());
  await page.reload();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
});
