import type { TransferLimits, TransferStatus } from "@drop/protocol/client";
import { getTransferStatus, setTransferLimits, setTransfersPaused, type APIResult } from "./api";

class TransferControls {
  /** Null until it has loaded. */
  status = $state.raw<TransferStatus | null>(null);
  hasLoadFailed = $state(false);

  async refresh(): Promise<void> {
    this.hasLoadFailed = !this.keep(await getTransferStatus());
  }

  /** Resolves with whether it was saved. */
  async setPaused(isPaused: boolean): Promise<boolean> {
    return this.keep(await setTransfersPaused(isPaused));
  }

  /** Resolves with whether they were saved. */
  async setLimits(limits: TransferLimits): Promise<boolean> {
    return this.keep(await setTransferLimits(limits));
  }

  private keep(result: APIResult<TransferStatus>): boolean {
    if (result.ok) this.status = result.data;
    return result.ok;
  }
}

/** The server's transfer settings, for every part of the settings page that shows or changes them. */
export const transferControls = new TransferControls();
