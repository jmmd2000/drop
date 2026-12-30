import { answerRequestOverRelay, DropError, receiveOverRelay, requestOverRelay, sendOverRelay, type OfferedFile, type SinkFactory, type TransferEvent } from "@drop/protocol/client";
import { createPrivateSink } from "../storage/privateStorage";
import { createSource } from "./fileSource";
import type { Failure, MessageFromWorker, MessageToWorker } from "./messages";

/** Runs one transfer away from the page, so the page stays responsive while files are encrypted. */

const controller = new AbortController();
let giveAnswer: (isAccepted: boolean) => void = () => undefined;

function post(message: MessageFromWorker): void {
  self.postMessage(message);
}

function postEvent(event: TransferEvent): void {
  post({ type: "event", event });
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
    case "send": {
      const { siteURL, requestCode } = message;
      const options = { siteURL, files: message.items.map(createSource), signal: controller.signal, onEvent: postEvent };
      const sending = requestCode ? answerRequestOverRelay({ ...options, code: requestCode }) : sendOverRelay(options);
      void run(sending.then(() => true));
      return;
    }
    case "receive": {
      const { siteURL, code, tabID } = message;
      void run(receiveOverRelay({ siteURL, code, signal: controller.signal, onEvent: postEvent, decide: files => askPage(files, tabID) }));
      return;
    }
    case "request": {
      const { siteURL, tabID } = message;
      void run(requestOverRelay({ siteURL, signal: controller.signal, onEvent: postEvent, decide: files => askPage(files, tabID) }));
      return;
    }
    case "answer":
      giveAnswer(message.isAccepted);
      return;
    case "cancel":
      controller.abort();
      return;
  }
});
