import type { MessageFromWorker, MessageToWorker } from "./messages";
import { ScreenWakeLock } from "./screenWakeLock";

/** Runs one transfer in a worker, and can keep the screen on until it ends. */
export class TransferRunner {
  private readonly worker = new Worker(new URL("./transferWorker.ts", import.meta.url), { type: "module" });
  private wakeLock: ScreenWakeLock | null = null;

  constructor(onMessage: (message: MessageFromWorker) => void) {
    this.worker.addEventListener("message", ({ data }: MessageEvent<MessageFromWorker>) => onMessage(data));
    this.worker.addEventListener("error", event => onMessage({ type: "failed", failure: { code: "protocolError", isFromPeer: false, message: event.message } }));
  }

  keepScreenOn(): void {
    this.wakeLock ??= new ScreenWakeLock();
  }

  post(message: MessageToWorker): void {
    this.worker.postMessage(message);
  }

  end(): void {
    this.worker.terminate();
    this.wakeLock?.release();
  }
}
