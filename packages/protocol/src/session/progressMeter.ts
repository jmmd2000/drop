const SPEED_WINDOW_MS = 5000;

export interface Progress {
  doneBytes: number;
  totalBytes: number;
  /** The speed over the last few seconds. */
  bytesPerSecond: number;
  /** Null when nothing is moving, so there is nothing to work it out from. */
  secondsLeft: number | null;
}

interface Sample {
  time: number;
  doneBytes: number;
}

/** Works out the speed and the time left as bytes arrive. */
export class ProgressMeter {
  private readonly totalBytes: number;
  private readonly now: () => number;
  private samples: Sample[];

  constructor(totalBytes: number, now: () => number = () => performance.now()) {
    this.totalBytes = totalBytes;
    this.now = now;
    this.samples = [{ time: now(), doneBytes: 0 }];
  }

  add(bytes: number): Progress {
    const time = this.now();
    const doneBytes = (this.samples.at(-1)?.doneBytes ?? 0) + bytes;
    const recent = this.samples.filter(sample => time - sample.time <= SPEED_WINDOW_MS);
    // After a long gap, the last sample is the only thing to measure from.
    const oldest = recent[0] ?? this.samples.at(-1) ?? { time, doneBytes };
    this.samples = [oldest, ...recent.slice(1), { time, doneBytes }];

    const elapsedSeconds = (time - oldest.time) / 1000;
    const bytesPerSecond = elapsedSeconds > 0 ? (doneBytes - oldest.doneBytes) / elapsedSeconds : 0;
    const secondsLeft = bytesPerSecond > 0 ? (this.totalBytes - doneBytes) / bytesPerSecond : null;
    return { doneBytes, totalBytes: this.totalBytes, bytesPerSecond, secondsLeft };
  }
}
