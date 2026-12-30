import { ReceiveTransfer } from "./receiveTransfer.svelte";

/** A new code takes over this long before the old one runs out, so a code that is on the page always works for a while. */
const RENEW_BEFORE_MS = 60_000;
/** After any other end, such as a lost connection. The server limits how many codes one address can ask for. */
const TRY_AGAIN_AFTER_MS = 10_000;

/** A code that asks for files, and that is replaced for as long as the page shows it. */
export class StandingRequest {
  private transfer = $state.raw<ReceiveTransfer | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly onOffer: (transfer: ReceiveTransfer) => void;
  private isStopped = false;

  /** Calls back when someone has joined and offers files. The transfer then belongs to the caller. */
  constructor(onOffer: (transfer: ReceiveTransfer) => void) {
    this.onOffer = onOffer;
    this.ask();
  }

  /** The code to show, or null while there is none. */
  get code(): string | null {
    const stage = this.transfer?.stage;
    return stage?.name === "asking" ? stage.code : null;
  }

  /** Ends the code. A transfer that has been handed over goes on. */
  stop(): void {
    if (this.isStopped) return;
    this.isStopped = true;
    clearTimeout(this.timer);
    this.transfer?.cancel();
    this.transfer = null;
  }

  private ask(): void {
    const transfer = ReceiveTransfer.ask({ keepsScreenOn: false, onStage: () => this.handleStage(transfer) });
    this.transfer = transfer;
  }

  private handleStage(transfer: ReceiveTransfer): void {
    // One that was replaced or stopped has nothing left to say.
    if (this.isStopped || transfer !== this.transfer) return;
    const { stage } = transfer;
    if (stage.name === "asking") {
      this.replaceAfter(stage.expiresAt - Date.now() - RENEW_BEFORE_MS);
    } else if (stage.name === "offered") {
      this.isStopped = true;
      clearTimeout(this.timer);
      this.onOffer(transfer);
    } else if (stage.name === "failed") {
      this.replaceAfter(TRY_AGAIN_AFTER_MS);
    }
  }

  private replaceAfter(milliseconds: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.transfer?.cancel();
        this.ask();
      },
      Math.max(milliseconds, TRY_AGAIN_AFTER_MS)
    );
  }
}
