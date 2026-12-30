import { FileOpener } from "../crypto/fileChunks";
import { DropError } from "../format/errors";
import type { OfferedFile } from "../format/peerMessages";
import { save, totalSize, type FileSink, type SinkFactory, type TransferEvent } from "./files";
import { runLastStep } from "./lastStep";
import { meetAsReceiver } from "./meeting";
import type { PeerChannel } from "./peerChannel";
import { ProgressMeter } from "./progressMeter";
import { runSession, type SessionOptions } from "./runSession";
import { ACKNOWLEDGE_EVERY_CHUNKS } from "./sendWindow";
import { DEFAULT_TIME_LIMITS, StallTimer } from "./timeLimits";

export interface ReceiveOptions extends SessionOptions {
  /** Shows the offer to the person. Resolves with where to put the files, or null to decline them. The signal aborts when there is nothing left to decide. */
  decide: (files: OfferedFile[], signal: AbortSignal) => Promise<SinkFactory | null>;
}

/** Receives the files after they are accepted. */
class FileReceiver {
  private readonly channel: PeerChannel;
  private readonly onEvent: (event: TransferEvent) => void;
  private readonly progressMeter: ProgressMeter;
  private readonly quietTimer: StallTimer;
  private writtenChunks = 0;
  private unacknowledgedChunks = 0;
  private unacknowledgedBytes = 0;

  constructor(channel: PeerChannel, files: OfferedFile[], quietMs: number, onEvent: (event: TransferEvent) => void) {
    this.channel = channel;
    this.onEvent = onEvent;
    this.progressMeter = new ProgressMeter(totalSize(files));
    this.quietTimer = new StallTimer(quietMs, () => onEvent({ type: "peerQuiet" }));
  }

  /** Receives the files into sinks. A file stays when only its confirmation fails. */
  async receiveAll(files: OfferedFile[], createSink: SinkFactory): Promise<void> {
    for (const [fileNumber, file] of files.entries()) {
      const sink = await save(file, () => createSink(file, fileNumber));
      const hash = await this.keepFile(file, fileNumber, sink);
      this.onEvent({ type: "fileFinished", fileNumber, hash });

      const confirm = () => this.channel.send({ type: "fileReceived", fileNumber, hash });
      if (fileNumber < files.length - 1) {
        await confirm();
      } else {
        await runLastStep(async () => {
          await confirm();
          await this.answerDone();
        });
      }
    }
  }

  private async answerDone(): Promise<void> {
    await this.waitForSender(this.channel.expect("done"));
    await this.channel.send({ type: "done" });
  }

  /** Receives one file into its sink, and resolves with its hash. The sink keeps the file only if every check passes. */
  private async keepFile(file: OfferedFile, fileNumber: number, sink: FileSink): Promise<string> {
    try {
      const hash = await this.receiveContent(file, fileNumber, sink);
      await save(file, () => sink.finish());
      return hash;
    } catch (error) {
      // The first error is the one that says what went wrong.
      await sink.discard().catch(() => undefined);
      throw error;
    }
  }

  private async receiveContent(file: OfferedFile, fileNumber: number, sink: FileSink): Promise<string> {
    const opener = new FileOpener(this.channel.dataKey, fileNumber, file.size);
    while (!opener.isComplete) {
      const chunk = await opener.open(await this.waitForSender(this.channel.receiveChunk()));
      await save(file, () => sink.write(chunk));
      await this.countWritten(chunk.length, opener.isComplete);
    }

    const hash = opener.finish();
    const sent = await this.waitForSender(this.channel.expect("fileSent"));
    if (sent.fileNumber !== fileNumber || sent.hash !== hash) throw new DropError("corrupt", "The file doesn't match the sender's hash");
    return hash;
  }

  private async waitForSender<Result>(message: Promise<Result>): Promise<Result> {
    this.quietTimer.start();
    try {
      return await message;
    } finally {
      this.quietTimer.stop();
    }
  }

  private async countWritten(bytes: number, isLastChunk: boolean): Promise<void> {
    this.writtenChunks += 1;
    this.unacknowledgedChunks += 1;
    this.unacknowledgedBytes += bytes;
    if (!isLastChunk && this.unacknowledgedChunks < ACKNOWLEDGE_EVERY_CHUNKS) return;

    await this.channel.send({ type: "acknowledge", chunks: this.writtenChunks });
    this.onEvent({ type: "progress", ...this.progressMeter.add(this.unacknowledgedBytes) });
    this.unacknowledgedChunks = 0;
    this.unacknowledgedBytes = 0;
  }
}

/** Meets the sender, answers its offer and receives the files. Resolves with false if they were declined. Always closes the transport. */
export async function receiveFiles(options: ReceiveOptions): Promise<boolean> {
  const { transport, code, decide, onEvent } = options;
  const { quietMs } = { ...DEFAULT_TIME_LIMITS, ...options.timeLimits };
  const meet = () => meetAsReceiver(transport, code);
  return runSession(options, meet, async ({ channel, files }) => {
    const createSink = await channel.waitFor(decide(files, channel.endSignal));
    if (!createSink) {
      await channel.send({ type: "decline" });
      return false;
    }
    await channel.send({ type: "accept" });
    onEvent({ type: "accepted" });

    await new FileReceiver(channel, files, quietMs, onEvent).receiveAll(files, createSink);
    return true;
  });
}
