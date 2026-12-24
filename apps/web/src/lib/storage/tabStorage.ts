import { listTabFolders, removeTabFolder } from "./privateStorage";

const LOCK_PREFIX = "drop-tab-";

/** This tab's name for its folder in private storage. */
export const TAB_ID = crypto.getRandomValues(new Uint32Array(4)).join("-");

/** Holds a lock for as long as this tab is open. The browser drops the lock when the tab goes, whatever way it goes. */
function holdTabLock(): Promise<void> {
  return new Promise(resolve => {
    void navigator.locks.request(LOCK_PREFIX + TAB_ID, () => {
      resolve();
      return new Promise(() => undefined);
    });
  });
}

/** Removes the files of tabs that have closed. The lock of a tab that is open keeps its files safe. */
async function removeClosedTabs(): Promise<void> {
  // Listed first. A tab takes its lock before it makes its folder, so an open tab's lock is there by the time of the next line.
  const folderNames = await listTabFolders();
  const { held = [] } = await navigator.locks.query();
  const openTabs = new Set(held.map(lock => lock.name));
  for (const folderName of folderNames) {
    // A folder that can't go now, such as one that another tab is already removing, must not keep the rest here.
    if (!openTabs.has(LOCK_PREFIX + folderName)) await removeTabFolder(folderName).catch(() => undefined);
  }
}

/** Gets this tab ready to store files. Wait for it before the first transfer. */
export async function prepareTabStorage(): Promise<void> {
  await holdTabLock();
  // Some browsers have no private storage in a private window, and then there is nothing to remove.
  await removeClosedTabs().catch(() => undefined);
}

/** Removes everything this tab has received. A file that is being saved stops, so call this only when the person starts something new. */
export async function clearTabStorage(): Promise<void> {
  await removeTabFolder(TAB_ID).catch(() => undefined);
}
