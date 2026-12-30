import { formatBytes, formatDuration, type Progress, type RetryReason } from "@drop/protocol/client";
import { printQRCode } from "./terminalQRCode";

const REDRAW_EVERY_MS = 200;

export const PEER_QUIET = "The other side has stopped responding. Still waiting.";

/** What to say while the server has no space for a join. */
export const SERVER_BUSY: Record<RetryReason, string> = {
  busy: "The server is busy. Still trying. The code still works.",
  rateLimited: "There were too many tries to join. Still trying. The code still works.",
};

/** Results go to standard output, so another program can read them. */
export function printResult(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Everything else goes to standard error. */
export function printStatus(line: string): void {
  process.stderr.write(`${line}\n`);
}

interface ShownCode {
  code: string;
  siteURL: string;
  /** What to run on the other device. */
  command: string;
  showsQRCode: boolean;
}

/** Shows a new code and every way to use it. */
export function printCode({ code, siteURL, command, showsQRCode }: ShownCode): void {
  const link = `${siteURL}/#${code}`;
  printResult(code);
  printStatus(`On the other device, run: ${command}`);
  printStatus(`Or open ${link}`);
  if (showsQRCode) printQRCode(link);
}

function describeProgress({ doneBytes, totalBytes, bytesPerSecond, secondsLeft }: Progress): string {
  const percent = totalBytes === 0 ? 100 : Math.floor((doneBytes / totalBytes) * 100);
  const parts = [`${percent}%`, `${formatBytes(doneBytes)} of ${formatBytes(totalBytes)}`, `${formatBytes(bytesPerSecond)}/s`];
  if (secondsLeft) parts.push(`${formatDuration(secondsLeft)} left`);
  return parts.join("  ");
}

/** One line that is drawn over itself. It shows only in a terminal. */
export class ProgressLine {
  private drawnAt = 0;

  draw(progress: Progress): void {
    const time = performance.now();
    const isFinished = progress.doneBytes === progress.totalBytes;
    if (!process.stderr.isTTY || (time - this.drawnAt < REDRAW_EVERY_MS && !isFinished)) return;
    this.drawnAt = time;
    // Goes back to the start of the line and clears it.
    process.stderr.write(`\r\x1b[K${describeProgress(progress)}`);
  }

  /** Ends the line, so what comes next doesn't join it. */
  end(): void {
    if (this.drawnAt > 0) process.stderr.write("\n");
    this.drawnAt = 0;
  }
}
