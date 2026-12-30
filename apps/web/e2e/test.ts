import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test as base, type BrowserContext, type Page } from "@playwright/test";
import { CommandLine } from "./commandLine";
import { OWNER_PASSWORD, SITE_URL } from "./site";

interface Fixtures {
  /** The site that the test uses. */
  siteURL: string;
  /** Opens another browser, which shares nothing with the first one. */
  openBrowser: () => Promise<BrowserContext>;
  /** The page of a browser that is signed in as the owner. */
  ownerPage: Page;
  commandLine: CommandLine;
}

/**
 * Every test gets a browser of its own, with a new profile on disk. WebKit only has private storage with a
 * profile on disk, and Firefox stops opening pages part way through a long run when one browser is used for all of it.
 */
export const test = base.extend<Fixtures>({
  siteURL: [SITE_URL, { option: true }],
  baseURL: ({ siteURL }, use) => use(siteURL),
  openBrowser: async ({ playwright, browserName, baseURL }, use) => {
    const opened: { context: BrowserContext; profileFolder: string }[] = [];
    await use(async () => {
      const profileFolder = await mkdtemp(path.join(tmpdir(), "drop-profile-"));
      const context = await playwright[browserName].launchPersistentContext(profileFolder, { baseURL });
      opened.push({ context, profileFolder });
      return context;
    });
    for (const { context, profileFolder } of opened) {
      await context.close();
      await rm(profileFolder, { recursive: true, force: true });
    }
  },
  context: async ({ openBrowser }, use) => use(await openBrowser()),
  ownerPage: async ({ context, page, siteURL }, use) => {
    await context.request.post("/api/sign-in", { headers: { origin: siteURL }, data: { password: OWNER_PASSWORD, client: "browser" } });
    await use(page);
  },
  commandLine: async ({ siteURL }, use) => {
    const commandLine = await CommandLine.create(siteURL);
    await use(commandLine);
    await commandLine.remove();
  },
  page: async ({ context }, use) => use(context.pages()[0] ?? (await context.newPage())),
});

/** Drops made-up files on the page. */
export function dropFiles(page: Page, count: number): Promise<void> {
  return page.evaluate(fileCount => {
    const transfer = new DataTransfer();
    for (let index = 0; index < fileCount; index++) {
      transfer.items.add(new File(["hello"], `file ${index}.txt`));
    }
    document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, count);
}

export { expect } from "@playwright/test";
