import { DropError, receiveOverRelay, sendOverRelay, type OfferedFile, type SinkFactory } from "@drop/protocol/client";
import { createPrivateSink } from "../storage/privateStorage";
import { createFileSource } from "./fileSource";
import type { Failure, MessageFromWorker, MessageToWorker } from "./messages";

/** Runs one transfer away from the page, so the page stays responsive while files are encrypted. */

const controller = new AbortController();
let giveAnswer: (isAccepted: boolean) => void = () => undefined;

function post(message: MessageFromWorker): void {
  self.postMessage(message);
}

function describeFailure(error: unknown): Failure {
  if (error instanceof DropError) return { code: error.code, isFromPeer: error.isFromPeer, message: error.message };
  return { code: "protocolError", isFromPeer: false, message: String(error) };
}

/** Shows the offer on the page, and waits for the person to answer. */
async function askPage(files: OfferedFile[], tabID: string): Promise<SinkFactory | null> {
  const answer = new Promise<boolean>(resolve => (giveAnswer = resolve));
  post({ type: "offered", files });
  return (await answer) ? () => createPrivateSink(tabID, file => post({ type: "fileReceived", file })) : null;
}

/** Runs a transfer that resolves with whether the files were accepted. */
async function run(transfer: Promise<boolean>): Promise<void> {
  try {
    post({ type: "finished", isAccepted: await transfer });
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
        }).then(() => true)
      );
      return;
    case "receive":
      void run(
        receiveOverRelay({
          siteURL: message.siteURL,
          code: message.code,
          signal: controller.signal,
          onEvent: event => post({ type: "event", event }),
          decide: files => askPage(files, message.tabID),
        })
      );
      return;
    case "answer":
      giveAnswer(message.isAccepted);
      return;
    case "cancel":
      controller.abort();
      return;
  }
});
