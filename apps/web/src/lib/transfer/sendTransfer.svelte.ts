import type { Progress, TransferEvent } from "@drop/protocol/client";
import type { Failure, MessageFromWorker } from "./messages";
import type { PickedItem } from "./pickedFiles";
import { TransferRunner } from "./transferRunner";

/** Where a send is. Each stage holds only what the page shows in it. */
export type SendStage =
  | { name: "connecting" }
  | { name: "waiting"; code: string; expiresAt: number }
  /** The receiver is there, and is looking at the offer. */
  | { name: "offered" }
  | { name: "sending"; progress: Progress | null; isPeerQuiet: boolean }
  | { name: "finished" }
  | { name: "failed"; failure: Failure };

/** One send, as the page sees it. The work happens in a worker. */
export class SendTransfer {
  readonly items: PickedItem[];
  stage = $state.raw<SendStage>({ name: "connecting" });
  /** How many files, from the first one, the receiver has whole. */
  confirmedCount = $state(0);
  private readonly runner = new TransferRunner(message => this.handleMessage(message));

  /** Without a code, the server gives one to share. With one, the files go to the person who asked for them. */
  constructor(items: PickedItem[], requestCode?: string) {
    this.items = items;
    this.runner.keepScreenOn();
    this.runner.post({ type: "send", siteURL: location.origin, items, requestCode });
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
      case "finished":
        this.end({ name: "finished" });
        return;
      case "failed":
        this.end({ name: "failed", failure: message.failure });
        return;
      case "offered":
      case "fileReceived":
        // Only a receive gets these.
        return;
    }
  }

  private handleEvent(event: TransferEvent): void {
    switch (event.type) {
      case "codeReady":
        this.stage = { name: "waiting", code: event.code, expiresAt: Date.now() + event.expiresInMs };
        return;
      case "connected":
        this.stage = { name: "offered" };
        return;
      case "accepted":
        this.stage = { name: "sending", progress: null, isPeerQuiet: false };
        return;
      case "progress":
        this.stage = { name: "sending", progress: event, isPeerQuiet: false };
        return;
      case "peerQuiet":
        if (this.stage.name === "sending") this.stage = { ...this.stage, isPeerQuiet: true };
        return;
      case "fileFinished":
        this.confirmedCount += 1;
        return;
      case "waitingForServer":
        return;
    }
  }

  private end(stage: SendStage): void {
    this.stage = stage;
    this.runner.end();
  }
}
