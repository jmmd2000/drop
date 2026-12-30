import { totalSize } from "@drop/protocol/client";
import { hasSpaceFor } from "./lib/storage/privateStorage";
import { keepSharedFiles } from "./lib/storage/sharedFiles";

/**
 * Catches files that another app shares with Drop, so they never leave the device as they are. Everything else
 * goes to the server as if this weren't here.
 */

/** TypeScript only knows these in a project that is all service workers. */
interface WorkerEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface RequestEvent extends WorkerEvent {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
interface ServiceWorker {
  addEventListener(type: "install" | "activate", listener: (event: WorkerEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: RequestEvent) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
}

const worker = self as unknown as ServiceWorker;

async function takeShare(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const files = form.getAll("files").filter(value => value instanceof File);
    if (!(await hasSpaceFor(totalSize(files)))) return Response.redirect("/share?failed", 303);
    await keepSharedFiles(files);
    return Response.redirect("/share", 303);
  } catch {
    return Response.redirect("/share?failed", 303);
  }
}

worker.addEventListener("install", event => event.waitUntil(worker.skipWaiting()));
worker.addEventListener("activate", event => event.waitUntil(worker.clients.claim()));
worker.addEventListener("fetch", event => {
  if (event.request.method === "POST" && new URL(event.request.url).pathname === "/share") event.respondWith(takeShare(event.request));
});
