import { removeSharedFiles, takeSharedFiles } from "./storage/sharedFiles";

/** What another app shared, when that is how this page was opened. */
export type OpenedShare = { ok: true; files: File[] } | { ok: false; problem: string };

/** Null when the page was opened in any other way. Files that were shared before and never looked at are removed then. */
async function openShare(): Promise<OpenedShare | null> {
  if (location.pathname !== "/share") {
    await removeSharedFiles().catch(() => undefined);
    return null;
  }
  const hasFailed = location.search === "?failed";
  // A reload is then a visit to the start page.
  history.replaceState(null, "", "/");
  if (hasFailed) return { ok: false, problem: "They don't fit on this device." };
  const files = await takeSharedFiles().catch(() => []);
  return files.length > 0 ? { ok: true, files } : { ok: false, problem: "Nothing arrived. Share them again." };
}

/** Taken once, when the page loads. */
export const shareAtLoad = openShare();
