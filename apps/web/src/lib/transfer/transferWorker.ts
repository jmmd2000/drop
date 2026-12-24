import { DropError, sendOverRelay } from "@drop/protocol/client";
import { createFileSource } from "./fileSource";
import type { Failure, MessageFromWorker, MessageToWorker } from "./messages";

/** Runs one transfer away from the page, so the page stays responsive while files are encrypted. */

const controller = new AbortController();

function post(message: MessageFromWorker): void {
  self.postMessage(message);
}

function describeFailure(error: unknown): Failure {
  if (error instanceof DropError) return { code: error.code, isFromPeer: error.isFromPeer, message: error.message };
  return { code: "protocolError", isFromPeer: false, message: String(error) };
}

async function run(transfer: Promise<unknown>): Promise<void> {
  try {
    await transfer;
    post({ type: "finished" });
  } catch (error) {
    post({ type: "failed", failure: describeFailure(error) });
  }
}

self.addEventListener("message", ({ data: message }: MessageEvent<MessageToWorker>) => {
  switch (message.type) {
    case "send":
      void run(
        sendOverRelay({
          siteURL: message.siteURL,
          files: message.files.map(createFileSource),
          signal: controller.signal,
          onEvent: event => post({ type: "event", event }),
        })
      );
      return;
    case "cancel":
      controller.abort();
      return;
  }
});
