import type { OfferedFile, Progress, RetryReason, TransferEvent } from "@drop/protocol/client";
import { TAB_ID } from "../storage/tabStorage";
import type { Failure, MessageFromWorker } from "./messages";
import { TransferRunner } from "./transferRunner";

/** Where a receive is. Each stage holds only what the page shows in it. */
export type ReceiveStage =
  | { name: "connecting" }
  /** The server has no space yet, and the worker keeps trying. */
  | { name: "waitingForServer"; reason: RetryReason }
  | { name: "offered" }
  | { name: "receiving"; progress: Progress | null; isPeerQuiet: boolean }
  | { name: "finished" }
  | { name: "declined" }
  | { name: "failed"; failure: Failure };

/** One receive, as the page sees it. The work happens in a worker. */
export class ReceiveTransfer {
  stage = $state.raw<ReceiveStage>({ name: "connecting" });
  files = $state.raw<OfferedFile[]>([]);
  /** Each file that has arrived and passed its check, in the order of the offer. They stay after a later file fails. */
  receivedFiles = $state.raw<File[]>([]);
  private readonly runner = new TransferRunner(message => this.handleMessage(message));

  constructor(code: string) {
    this.runner.post({ type: "receive", siteURL: location.origin, code, tabID: TAB_ID });
  }

  answer(isAccepted: boolean): void {
    this.runner.post({ type: "answer", isAccepted });
  }

  /** Cancels the transfer. The stage changes once the other side has been told. */
  cancel(): void {
    this.runner.post({ type: "cancel" });
  }

  private handleMessage(message: MessageFromWorker): void {
    switch (message.type) {
      case "event":
        this.handleEvent(message.event);
        return;
      case "offered":
        this.files = message.files;
        this.stage = { name: "offered" };
        return;
      case "fileReceived":
        this.receivedFiles = [...this.receivedFiles, message.file];
        return;
      case "finished":
        this.end({ name: message.isAccepted ? "finished" : "declined" });
        return;
      case "failed":
        this.end({ name: "failed", failure: message.failure });
        return;
    }
  }

  private handleEvent(event: TransferEvent): void {
    switch (event.type) {
      case "waitingForServer":
        this.stage = { name: "waitingForServer", reason: event.reason };
        return;
      case "accepted":
        this.stage = { name: "receiving", progress: null, isPeerQuiet: false };
        return;
      case "progress":
        this.stage = { name: "receiving", progress: event, isPeerQuiet: false };
        return;
      case "connected":
      case "codeReady":
      case "peerQuiet":
        if (this.stage.name === "receiving") this.stage = { ...this.stage, isPeerQuiet: true };
        return;
      case "fileFinished":
        return;
    }
  }

  private end(stage: ReceiveStage): void {
    this.stage = stage;
    this.runner.end();
  }
}
