import type { Progress } from "@drop/protocol/client";

/** How much has moved, from 0 to 1. Empty files have nothing to move. */
export function progressShare(progress: Progress | null): number {
  if (!progress || progress.totalBytes === 0) return 0;
  return progress.doneBytes / progress.totalBytes;
}
