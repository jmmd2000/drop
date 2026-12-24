import { FileSealer } from "../crypto/fileChunks";
import { splitIntoChunks } from "../format/chunks";
import { DropError } from "../format/errors";
import { offeredFilesSchema, type OfferedFile, type PeerMessage } from "../format/peerMessages";
import { AsyncQueue } from "./asyncQueue";
import { totalSize, type FileSource, type TransferEvent } from "./files";
import { meetAsSender } from "./meeting";
import { requireType, type PeerChannel } from "./peerChannel";
import { ProgressMeter } from "./progressMeter";
import { SendWindow } from "./sendWindow";
import type { Transport } from "./transport";

export interface SendOptions {
  transport: Transport;
  code: string;
  files: FileSource[];
  onEvent: (event: TransferEvent) => void;
}

/** Checks files before anyone is asked to join. Throws a `badOffer` that says what is wrong. */
export function checkFilesCanBeOffered(files: OfferedFile[]): void {
  const result = offeredFilesSchema.safeParse(files);
  if (!result.success) {
    throw new DropError("badOffer", result.error.issues[0]?.message ?? "These files can't be offered");
  }
}

async function offerFiles(channel: PeerChannel, files: FileSource[]): Promise<void> {
  await channel.send({ type: "offer", files: files.map(({ name, size, type }) => ({ name, size, type })) });
  const answer = await channel.receive();
  if (answer.type === "decline") throw new DropError("declined", "The receiver declined the files");
  requireType(answer, "accept");
}

/** Sends the files after they are accepted. It reads the receiver's messages while the chunks go out. */
class FileSender {
  private readonly channel: PeerChannel;
  private readonly onEvent: (event: TransferEvent) => void;
  private readonly progressMeter: ProgressMeter;
  private readonly window = new SendWindow();
  /** Every message from the receiver except acknowledgements. */
  private readonly inbox = new AsyncQueue<PeerMessage>();

  constructor(channel: PeerChannel, files: FileSource[], onEvent: (event: TransferEvent) => void) {
    this.channel = channel;
    this.onEvent = onEvent;
    this.progressMeter = new ProgressMeter(totalSize(files));
  }

  /** Sends one file, and resolves once the receiver has confirmed it. Send each file number only once. */
  async sendFile(file: FileSource, fileNumber: number): Promise<void> {
    const sealer = new FileSealer(this.channel.dataKey, fileNumber, file.size);
    for await (const chunk of splitIntoChunks(file.read())) {
      await this.window.waitForRoom();
      const frame = await sealer.seal(chunk);
      this.window.addChunk(chunk.length);
      await this.channel.sendChunk(frame);
    }
    const hash = sealer.finish();
    await this.channel.send({ type: "fileSent", fileNumber, hash });

    const reply = requireType(await this.inbox.next(), "fileReceived");
    if (reply.fileNumber !== fileNumber || reply.hash !== hash) throw new DropError("corrupt", "The receiver has a different file");
    this.onEvent({ type: "fileFinished", fileNumber, hash });
  }

  /** Says that every file is sent, and waits for the receiver to say the same. */
  async finish(): Promise<void> {
    await this.channel.send({ type: "done" });
    requireType(await this.inbox.next(), "done");
  }

  /** Reads until the connection ends. A failure here reaches whichever part is waiting for the receiver. */
  async readMessages(): Promise<void> {
    try {
      while (true) {
        const message = await this.channel.receive();
        if (message.type === "acknowledge") {
          this.onEvent({ type: "progress", ...this.progressMeter.add(this.window.acknowledge(message.chunks)) });
        } else {
          this.inbox.push(message);
        }
      }
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      this.window.fail(failure);
      this.inbox.fail(failure);
    }
  }
}

/** Meets the receiver, offers it the files and sends them. Always closes the transport. */
export async function sendFiles({ transport, code, files, onEvent }: SendOptions): Promise<void> {
  try {
    checkFilesCanBeOffered(files);
    const channel = await meetAsSender(transport, code);
    onEvent({ type: "connected" });
    await offerFiles(channel, files);
    onEvent({ type: "accepted" });

    const sender = new FileSender(channel, files, onEvent);
    void sender.readMessages();
    for (const [fileNumber, file] of files.entries()) {
      await sender.sendFile(file, fileNumber);
    }
    await sender.finish();
  } finally {
    transport.close();
  }
}
