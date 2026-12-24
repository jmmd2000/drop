export function startTransferWorker(): Worker {
  return new Worker(new URL("./transferWorker.ts", import.meta.url), { type: "module" });
}
