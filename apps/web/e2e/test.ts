import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test as base, type BrowserContext } from "@playwright/test";

interface Fixtures {
  /** Opens another browser, which shares nothing with the first one. */
  openBrowser: () => Promise<BrowserContext>;
}

/**
 * Every test gets a browser of its own, with a new profile on disk. WebKit only has private storage with a
 * profile on disk, and Firefox stops opening pages part way through a long run when one browser is used for all of it.
 */
export const test = base.extend<Fixtures>({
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
  page: async ({ context }, use) => use(context.pages()[0] ?? (await context.newPage())),
});

export { expect } from "@playwright/test";
