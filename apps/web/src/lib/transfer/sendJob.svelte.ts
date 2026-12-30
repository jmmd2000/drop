import type { DropErrorCode } from "@drop/protocol/client";
import type { PickedItem } from "./pickedFiles";
import type { FileRow } from "./receivedFiles.svelte";
import { SendTransfer, type SendStage } from "./sendTransfer.svelte";

/** The same thing would happen again, so another try is no use. */
const FINAL_FAILURES: ReadonlySet<DropErrorCode> = new Set<DropErrorCode>([
  "badOffer",
  "inviteExpired",
  "inviteRevoked",
  "inviteUsedUp",
  "ownerOnly",
  "protocolError",
  "signedOut",
  "signInRequired",
  "upgradeRequired",
]);

/** Files that someone picked together. Sending them can take more than one try, and each try is a transfer. */
export class SendJob {
  readonly items: PickedItem[];
  /** The code of the person who asked for the files, in this try. Undefined when this page made its own code. */
  requestCode = $state.raw<string>();
  private transfer = $state.raw() as SendTransfer;
  /** What the other device had before this try. */
  private arrivedEarlier = $state.raw<PickedItem[]>([]);
  /** Files that this device can't read any more. */
  private unreadable = $state.raw<PickedItem[]>([]);

  /** With the code of someone who asked for files, the files go to them. Without one, the server gives a code to share. */
  constructor(items: PickedItem[], requestCode?: string) {
    this.items = items;
    this.start(items, requestCode);
  }

  get stage(): SendStage {
    return this.transfer.stage;
  }

  /** Every file, except the ones that ended an earlier try. */
  readonly readable = $derived.by(() => this.items.filter(item => !this.unreadable.includes(item)));

  /** The files that the other device has whole. */
  readonly arrived = $derived.by(() => [...this.arrivedEarlier, ...this.transfer.items.slice(0, this.transfer.confirmedCount)]);
  readonly arrivedEarlierCount = $derived(this.arrivedEarlier.length);
  readonly isResumed = $derived(this.arrivedEarlier.length > 0);
  readonly isOver = $derived(this.stage.name === "finished" || this.stage.name === "failed");

  /** The file that ended this try, because it can't be read or it changed. Files go one by one, so it's the first that hasn't arrived. */
  readonly badFile = $derived.by(() => {
    if (this.stage.name !== "failed" || this.stage.failure.isFromPeer) return null;
    const isFileFault = this.stage.failure.code === "readFailed" || this.stage.failure.code === "fileChanged";
    return isFileFault ? (this.transfer.items[this.transfer.confirmedCount] ?? null) : null;
  });

  /** What another try can still send. */
  readonly missing = $derived.by(() => this.readable.filter(item => !this.arrived.includes(item) && item !== this.badFile));

  readonly canTryAgain = $derived.by(() => {
    if (this.stage.name !== "failed") return false;
    // Fewer files are left than before, so they can fit.
    if (this.stage.failure.code === "transferTooBig") return this.transfer.confirmedCount > 0;
    return !FINAL_FAILURES.has(this.stage.failure.code);
  });

  readonly rows = $derived.by(() =>
    this.items.map((item, index): FileRow => {
      const hasArrived = this.arrived.includes(item);
      return {
        id: String(index),
        name: item.name,
        size: item.size,
        sentFile: item instanceof File ? item : undefined,
        isConfirmed: hasArrived,
        isMissing: !hasArrived && this.arrived.length > 0 && (this.isOver || this.isResumed),
      };
    })
  );

  /** Sends what has not arrived. A code sends it to the person who made that code. */
  sendMissing(requestCode?: string): void {
    if (this.badFile) this.unreadable = [...this.unreadable, this.badFile];
    this.arrivedEarlier = this.arrived;
    this.start(this.missing, requestCode);
  }

  /** Sends what is missing. When only the end went wrong, that is nothing, and every file goes. */
  sendRest(requestCode: string): void {
    if (this.missing.length > 0) this.sendMissing(requestCode);
    else this.sendAll(requestCode);
  }

  /** Sends every file again, for someone who no longer has the ones that arrived. */
  sendAll(requestCode?: string): void {
    this.arrivedEarlier = [];
    this.start(this.readable, requestCode);
  }

  cancel(): void {
    this.transfer.cancel();
  }

  private start(items: PickedItem[], requestCode: string | undefined): void {
    this.requestCode = requestCode;
    this.transfer = new SendTransfer(items, requestCode);
  }
}
