import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";

const CODE_PATTERN = /^\d+-[a-z]+-[a-z]+$/;

/** Picks files, and gives the code that the page shows. */
async function pickFiles(page: Page, filePaths: string[]): Promise<string> {
  await page.goto("/");
  await page.getByLabel("Files").setInputFiles(filePaths);
  const code = page.getByText(CODE_PATTERN);
  await expect(code).toBeVisible();
  return code.innerText();
}

test("files that are sent from the page arrive whole at the command line", async ({ ownerPage, commandLine }) => {
  const content = randomBytes(5_000_000);
  const sentPath = path.join(commandLine.folder, "sent.bin");
  await writeFile(sentPath, content);

  commandLine.run(["receive", await pickFiles(ownerPage, [sentPath]), "--yes"]);
  await expect(ownerPage.getByRole("status")).toHaveText("Sent");
  expect(await commandLine.waitForExit()).toBe(0);
  expect((await readFile(path.join(commandLine.folder, "sent (2).bin"))).equals(content)).toBe(true);
});

test("the page stays responsive during a large file, and cancelling it tells the other side", async ({ ownerPage, commandLine }) => {
  const largePath = path.join(commandLine.folder, "large.bin");
  await writeFile(largePath, randomBytes(400_000_000));
  commandLine.run(["receive", await pickFiles(ownerPage, [largePath]), "--yes"]);
  await expect(ownerPage.getByRole("status")).toHaveText("Sending");

  // Times a second's worth of short waits. Work on the page itself would make one of them long.
  const longestPause = await ownerPage.evaluate(async () => {
    const stopAt = performance.now() + 1000;
    let longest = 0;
    while (performance.now() < stopAt) {
      const startedAt = performance.now();
      await new Promise(resolve => setTimeout(resolve, 0));
      longest = Math.max(longest, performance.now() - startedAt);
    }
    return longest;
  });
  expect(longestPause).toBeLessThan(200);

  await ownerPage.getByRole("button", { name: "Cancel" }).click();
  await expect(ownerPage.getByRole("status")).toHaveText("Not sent");
  expect(await commandLine.waitForExit()).toBe(1);
  expect(commandLine.errorOutput).toContain("The other side cancelled.");
});
