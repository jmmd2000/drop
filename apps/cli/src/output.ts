import { formatBytes, formatDuration, type Progress } from "@drop/protocol/client";

const REDRAW_EVERY_MS = 200;

export const PEER_QUIET = "The other side has stopped responding. Still waiting.";

/** Results go to standard output, so another program can read them. */
export function printResult(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Everything else goes to standard error. */
export function printStatus(line: string): void {
  process.stderr.write(`${line}\n`);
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
