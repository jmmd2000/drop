/**
 * Asks the browser to keep the screen on. A phone that locks drops its connection, and a transfer can't carry on
 * after that. A browser that can't do it, or won't, is left as it is.
 */
export class ScreenWakeLock {
  private isWanted = true;
  private lock: WakeLockSentinel | null = null;

  constructor() {
    document.addEventListener("visibilitychange", this.request);
    this.request();
  }

  release(): void {
    this.isWanted = false;
    document.removeEventListener("visibilitychange", this.request);
    void this.lock?.release();
  }

  /** The browser lets go of the lock whenever the page is hidden, so it has to be asked again each time. */
  private readonly request = (): void => {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    void navigator.wakeLock.request("screen").then(
      lock => {
        this.lock = lock;
        // The transfer can end while the browser is still answering.
        if (!this.isWanted) void lock.release();
      },
      () => undefined
    );
  };
}
