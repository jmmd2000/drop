import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;
const SMALL_FILE = { name: "a.txt", mimeType: "", buffer: Buffer.from("hello") };

test("a receive works with the keyboard alone, and each stage is read aloud once", async ({ ownerPage, openBrowser }) => {
  await ownerPage.goto("/");
  await ownerPage.getByLabel("Choose files").setInputFiles([SMALL_FILE]);
  const code = await ownerPage.getByText(CODE_PATTERN).innerText();

  const receiver = await openBrowser();
  const page = receiver.pages()[0] ?? (await receiver.newPage());
  await page.goto("/");
  const announcement = page.getByRole("region", { name: "Receive" }).getByRole("status");
  await expect(announcement).toHaveText("");
  await announcement.evaluate(line => {
    const announced: string[] = [];
    Object.assign(window, { announced });
    new MutationObserver(() => announced.push(line.textContent)).observe(line, { childList: true, characterData: true, subtree: true });
  });

  await page.getByLabel("Code").focus();
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Accept" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(announcement).toHaveText("Received, 1 file, 5 B");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Receive another" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Code")).toBeFocused();

  const announced = await page.evaluate(() => (window as unknown as { announced: string[] }).announced);
  expect(announced).toEqual(["Connecting", "Accept 1 file?, 5 B", "Receiving", "Received, 1 file, 5 B", ""]);
});

test("nothing moves when the device asks for less motion", async ({ ownerPage }) => {
  await ownerPage.emulateMedia({ reducedMotion: "reduce" });
  await ownerPage.addInitScript(() => {
    const started: string[] = [];
    Object.assign(window, { started });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...options) {
      started.push(this.className);
      return animate.apply(this, options);
    };
    for (const type of ["animationstart", "transitionrun"]) document.addEventListener(type, () => started.push(type), true);
  });
  await ownerPage.goto("/");
  await ownerPage.getByRole("button", { name: "Receive" }).first().click();
  await ownerPage.getByRole("button", { name: "Send", exact: true }).click();
  await ownerPage.getByLabel("Choose files").setInputFiles([SMALL_FILE]);
  await expect(ownerPage.getByText(CODE_PATTERN)).toBeVisible();
  expect(await ownerPage.evaluate(() => (window as unknown as { started: string[] }).started)).toEqual([]);
});
