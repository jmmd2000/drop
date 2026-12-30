import type { OfferedFile, Progress, RetryReason, TransferEvent } from "@drop/protocol/client";
import { TAB_ID } from "../storage/tabStorage";
import type { Failure, MessageFromWorker } from "./messages";
import type { FileRow } from "./receivedFiles.svelte";
import { TransferRunner } from "./transferRunner";

/** Where a receive is. Each stage holds only what the page shows in it. */
export type ReceiveStage =
  | { name: "connecting" }
  /** The server has no space yet, and the worker keeps trying. */
  | { name: "waitingForServer"; reason: RetryReason }
  /** This side asked for files, and nobody has joined yet. */
  | { name: "asking"; code: string; expiresAt: number }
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
  readonly rows = $derived(this.files.map(({ name, size }, index): FileRow => ({ id: `${this.id}-${index}`, name, size, receivedFile: this.receivedFiles[index] })));
  /** Nothing more happens in it. */
  readonly isOver = $derived(["finished", "declined", "failed"].includes(this.stage.name));
  wasAccepted = false;
  /** This side made the code. */
  isAsked = false;
  private readonly id = crypto.randomUUID();
  private readonly runner = new TransferRunner(message => this.handleMessage(message));
  private onStage: () => void = () => undefined;

  /** Joins a sender with the code that they shared. */
  static join(code: string): ReceiveTransfer {
    const transfer = new ReceiveTransfer();
    transfer.runner.keepScreenOn();
    transfer.runner.post({ type: "receive", siteURL: location.origin, code, tabID: TAB_ID });
    return transfer;
  }

  /** Asks for files, and gets a code to share. The screen can go off until someone joins. */
  static ask({ keepsScreenOn, onStage }: { keepsScreenOn: boolean; onStage?: () => void }): ReceiveTransfer {
    const transfer = new ReceiveTransfer();
    transfer.isAsked = true;
    if (onStage) transfer.onStage = onStage;
    if (keepsScreenOn) transfer.runner.keepScreenOn();
    transfer.runner.post({ type: "request", siteURL: location.origin, tabID: TAB_ID });
    return transfer;
  }

  answer(isAccepted: boolean): void {
    this.runner.post({ type: "answer", isAccepted });
  }

  /** Cancels the transfer. The stage changes once the other side has been told. */
  cancel(): void {
    this.runner.post({ type: "cancel" });
  }

  private handleMessage(message: MessageFromWorker): void {
    const stageBefore = this.stage.name;
    this.applyMessage(message);
    if (this.stage.name !== stageBefore) this.onStage();
  }

  private applyMessage(message: MessageFromWorker): void {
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
        this.wasAccepted = true;
        this.stage = { name: "receiving", progress: null, isPeerQuiet: false };
        return;
      case "progress":
        this.stage = { name: "receiving", progress: event, isPeerQuiet: false };
        return;
      case "codeReady":
        this.stage = { name: "asking", code: event.code, expiresAt: Date.now() + event.expiresInMs };
        return;
      case "connected":
        this.runner.keepScreenOn();
        return;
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
