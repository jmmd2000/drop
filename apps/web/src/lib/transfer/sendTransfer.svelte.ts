import type { Progress, TransferEvent } from "@drop/protocol/client";
import type { Failure, MessageFromWorker, MessageToWorker } from "./messages";
import { ScreenWakeLock } from "./screenWakeLock";
import { startTransferWorker } from "./startTransferWorker";

/** Where a send is. Each stage holds only what the page shows in it. */
export type SendStage =
  | { name: "connecting" }
  | { name: "waiting"; code: string; expiresAt: number }
  /** The receiver is there, and is looking at the offer. */
  | { name: "offered" }
  | { name: "sending"; progress: Progress | null }
  | { name: "finished" }
  | { name: "failed"; failure: Failure };

/** One send, as the page sees it. The work happens in a worker. */
export class SendTransfer {
  readonly files: File[];
  stage = $state.raw<SendStage>({ name: "connecting" });
  /** The SHA-256 of each file that the receiver has confirmed, in the order of the files. */
  hashes = $state.raw<string[]>([]);
  private readonly worker: Worker;
  private readonly wakeLock = new ScreenWakeLock();

  constructor(files: File[]) {
    this.files = files;
    this.worker = startTransferWorker();
    this.worker.addEventListener("message", ({ data }: MessageEvent<MessageFromWorker>) => this.handleMessage(data));
    this.worker.addEventListener("error", event => this.fail({ code: "protocolError", isFromPeer: false, message: event.message }));
    this.post({ type: "send", siteURL: location.origin, files });
  }

  /** Cancels the transfer. The stage changes once the other side has been told. */
  cancel(): void {
    this.post({ type: "cancel" });
  }

  private post(message: MessageToWorker): void {
    this.worker.postMessage(message);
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
        this.fail(message.failure);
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
        this.stage = { name: "sending", progress: null };
        return;
      case "progress":
        this.stage = { name: "sending", progress: event };
        return;
      case "fileFinished":
        this.hashes = [...this.hashes, event.hash];
        return;
      case "waitingForServer":
        return;
    }
  }

  private fail(failure: Failure): void {
    this.end({ name: "failed", failure });
  }

  private end(stage: SendStage): void {
    this.stage = stage;
    this.worker.terminate();
    this.wakeLock.release();
  }
}
