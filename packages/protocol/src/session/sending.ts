import { FileSealer } from "../crypto/fileChunks";
import { splitIntoChunks } from "../format/chunks";
import { DropError } from "../format/errors";
import { offeredFilesSchema, type OfferedFile, type PeerMessage, type PeerMessageOf } from "../format/peerMessages";
import { AsyncQueue } from "./asyncQueue";
import { readSource, totalSize, type FileSource, type TransferEvent } from "./files";
import { runLastStep } from "./lastStep";
import { meetAsSender } from "./meeting";
import { requireType, type PeerChannel } from "./peerChannel";
import { ProgressMeter } from "./progressMeter";
import { runSession, type SessionOptions } from "./runSession";
import { SendWindow } from "./sendWindow";
import { DEFAULT_TIME_LIMITS, stalled, StallTimer, type TimeLimits } from "./timeLimits";

export interface SendOptions extends SessionOptions {
  files: FileSource[];
}

/** Checks files before anyone is asked to join. Throws a `badOffer` that says what is wrong. */
export function checkFilesCanBeOffered(files: OfferedFile[]): void {
  const result = offeredFilesSchema.safeParse(files);
  if (!result.success) {
    throw new DropError("badOffer", result.error.issues[0]?.message ?? "These files can't be offered");
  }
}

/** Waits for a person on the other side to answer the offer, which can take any time. */
async function waitForAnswer(channel: PeerChannel): Promise<void> {
  const answer = await channel.receive();
  if (answer.type === "decline") throw new DropError("declined", "The receiver declined the files");
  requireType(answer, "accept");
}

/** Sends the files after they are accepted. It reads the receiver's messages while the chunks go out. */
class FileSender {
  private readonly channel: PeerChannel;
  private readonly onEvent: (event: TransferEvent) => void;
  private readonly progressMeter: ProgressMeter;
  private readonly stallTimer: StallTimer;
  private readonly quietTimer: StallTimer;
  private readonly window = new SendWindow();
  /** Every message from the receiver except acknowledgements. */
  private readonly inbox = new AsyncQueue<PeerMessage>();
  private isReplyDue = false;

  constructor(channel: PeerChannel, files: OfferedFile[], { stallMs, quietMs }: Pick<TimeLimits, "stallMs" | "quietMs">, onEvent: (event: TransferEvent) => void) {
    this.channel = channel;
    this.onEvent = onEvent;
    this.progressMeter = new ProgressMeter(totalSize(files));
    this.stallTimer = new StallTimer(stallMs, () => channel.end(stalled()));
    this.quietTimer = new StallTimer(quietMs, () => onEvent({ type: "peerQuiet" }));
  }

  /** Sends every file, one after another, and waits for the receiver to say it's done too. */
  async sendAll(files: FileSource[]): Promise<void> {
    void this.readMessages();
    try {
      for (const [fileNumber, file] of files.entries()) {
        await this.sendFile(file, fileNumber);
      }
      await runLastStep(async () => {
        await this.ask({ type: "done" }, "done");
      });
    } finally {
      this.stallTimer.end();
      this.quietTimer.end();
    }
  }

  private async sendFile(file: FileSource, fileNumber: number): Promise<void> {
    const sealer = new FileSealer(this.channel.dataKey, fileNumber, file.size);
    for await (const chunk of splitIntoChunks(readSource(file))) {
      await this.window.waitForRoom();
      const frame = await sealer.seal(chunk);
      this.window.addChunk(chunk.length);
      if (this.window.isAcknowledgementDue) this.startTimers();
      await this.channel.sendChunk(frame);
    }
    const hash = sealer.finish();

    const reply = await this.ask({ type: "fileSent", fileNumber, hash }, "fileReceived");
    if (reply.fileNumber !== fileNumber || reply.hash !== hash) throw new DropError("corrupt", "The receiver has a different file");
    this.onEvent({ type: "fileFinished", fileNumber, hash });
  }

  /** Reads until the connection ends. A failure here reaches whichever part is waiting for the receiver. */
  private async readMessages(): Promise<void> {
    try {
      while (true) {
        this.handleMessage(await this.channel.receive());
      }
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      this.window.fail(failure);
      this.inbox.fail(failure);
    }
  }

  private handleMessage(message: PeerMessage): void {
    if (message.type === "acknowledge") {
      this.onEvent({ type: "progress", ...this.progressMeter.add(this.window.acknowledge(message.chunks)) });
    } else {
      this.isReplyDue = false;
      this.inbox.push(message);
    }
    this.stallTimer.stop();
    this.quietTimer.stop();
    if (this.isReplyDue || this.window.isAcknowledgementDue) this.startTimers();
  }

  /** Both run while the receiver owes an answer. */
  private startTimers(): void {
    this.stallTimer.start();
    this.quietTimer.start();
  }

  private async ask<Type extends PeerMessage["type"]>(message: PeerMessage, replyType: Type): Promise<PeerMessageOf<Type>> {
    this.isReplyDue = true;
    this.startTimers();
    await this.channel.send(message);
    return requireType(await this.inbox.next(), replyType);
  }
}

/** Meets the receiver, offers it the files and sends them. Always closes the transport. */
export async function sendFiles(options: SendOptions): Promise<void> {
  const { transport, code, files: sources, onEvent } = options;
  const timeLimits = { ...DEFAULT_TIME_LIMITS, ...options.timeLimits };
  checkFilesCanBeOffered(sources);
  const meet = () => meetAsSender(transport, code, sources);
  await runSession(options, meet, async ({ channel, files }) => {
    await waitForAnswer(channel);
    onEvent({ type: "accepted" });

    await new FileSender(channel, files, timeLimits, onEvent).sendAll(sources);
  });
}
