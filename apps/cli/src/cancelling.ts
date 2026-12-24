/** Cancels on Ctrl-C, so the other side is told and unfinished files are removed. A second Ctrl-C stops at once. */
export function cancelOnInterrupt(): AbortController {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  return controller;
}
