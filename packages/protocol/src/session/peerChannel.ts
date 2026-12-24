import { ControlOpener, ControlSealer } from "../crypto/controlChannel";
import type { SessionKeys } from "../crypto/sessionKeys";
import { DropError } from "../format/errors";
import { decodeFrame, type ChunkFrame } from "../format/frames";
import { peerMessageSchema, type PeerMessage, type PeerMessageOf } from "../format/peerMessages";
import { AsyncQueue } from "./asyncQueue";
import { cancelledByPeer } from "./cancelling";
import { MAX_UNREAD_FRAMES, type Transport } from "./transport";

export type PeerRole = "sender" | "receiver";

/** Checks that a message is the one type that can come next. */
export function requireType<Type extends PeerMessage["type"]>(message: PeerMessage, type: Type): PeerMessageOf<Type> {
  if (!isMessageOf(message, type)) throw new DropError("corrupt", `A ${message.type} message arrived when ${type} was due`);
  return message;
}

function isMessageOf<Type extends PeerMessage["type"]>(message: PeerMessage, type: Type): message is PeerMessageOf<Type> {
  return message.type === type;
}

/** The encrypted conversation with the other side, after the handshake. It reads all the time, so it notices at once when the conversation ends. */
export class PeerChannel {
  /** Encrypts file data, in one direction only. */
  readonly dataKey: CryptoKey;
  private readonly transport: Transport;
  private readonly sealer: ControlSealer<PeerMessage>;
  private readonly opener: ControlOpener<PeerMessage>;
  private readonly inbox = new AsyncQueue<PeerMessage | ChunkFrame>(MAX_UNREAD_FRAMES);
  private readonly endController = new AbortController();
  private lastSend: Promise<void> = Promise.resolve();

  constructor(transport: Transport, keys: SessionKeys, role: PeerRole) {
    const [ownKey, peerKey] = role === "sender" ? [keys.controlFromSender, keys.controlFromReceiver] : [keys.controlFromReceiver, keys.controlFromSender];
    this.dataKey = keys.data;
    this.transport = transport;
    this.sealer = new ControlSealer(ownKey);
    this.opener = new ControlOpener(peerKey, value => peerMessageSchema.parse(value));
    void this.readFrames();
  }

  /** Aborts when the conversation ends, whichever side ended it. */
  get endSignal(): AbortSignal {
    return this.endController.signal;
  }

  send(message: PeerMessage): Promise<void> {
    return this.sendInOrder(() => this.sealer.seal(message));
  }

  /** Sends a chunk that is already encrypted. */
  sendChunk(frame: Uint8Array<ArrayBuffer>): Promise<void> {
    return this.sendInOrder(async () => frame);
  }

  async receive(): Promise<PeerMessage> {
    const received = await this.inbox.next();
    if (received.type === "chunk") throw new DropError("corrupt", "A chunk arrived when a message was due");
    return received;
  }

  async receiveChunk(): Promise<ChunkFrame> {
    const received = await this.inbox.next();
    if (received.type !== "chunk") throw new DropError("corrupt", `A ${received.type} message arrived when a chunk was due`);
    return received;
  }

  /** Waits for the one type of message that can come next. */
  async expect<Type extends PeerMessage["type"]>(type: Type): Promise<PeerMessageOf<Type>> {
    return requireType(await this.receive(), type);
  }

  /** Waits for something outside the conversation, such as a person. Fails as soon as the conversation ends. */
  async waitFor<Result>(work: Promise<Result>): Promise<Result> {
    const ended = new Promise<never>((_resolve, reject) => {
      const rejectWithReason = () => reject(this.endSignal.reason as Error);
      if (this.endSignal.aborted) rejectWithReason();
      this.endSignal.addEventListener("abort", rejectWithReason, { once: true });
    });
    return Promise.race([ended, work]);
  }

  /** Two sends at once could otherwise swap places while they are being encrypted, and the other side would refuse both. */
  private sendInOrder(makeFrame: () => Promise<Uint8Array<ArrayBuffer>>): Promise<void> {
    const sent = this.lastSend.then(async () => {
      const frame = await makeFrame();
      await this.transport.send(frame).catch(() => this.failWithReason());
    });
    this.lastSend = sent.catch(() => undefined);
    return sent;
  }

  /**
   * Fails with the reason that the conversation ended. A send fails as soon as the path has closed, but the
   * other side's last message, which says why, may not have been read yet.
   */
  private failWithReason(): Promise<never> {
    return this.waitFor(new Promise(() => undefined));
  }

  /** Ends the conversation on this side, so everything that waits for the other side fails at once. */
  end(error: Error): void {
    this.inbox.failNow(error);
    this.endController.abort(error);
  }

  private handleMessage(message: PeerMessage): void {
    if (message.type === "cancel") {
      this.end(cancelledByPeer(message.reason));
    } else {
      this.inbox.push(message);
    }
  }

  private async readFrames(): Promise<void> {
    try {
      while (true) {
        const frame = decodeFrame(await this.transport.receive());
        if (frame.type === "chunk") {
          this.inbox.push(frame);
        } else if (frame.type === "control") {
          this.handleMessage(await this.opener.open(frame));
        } else if (frame.type === "cancelled") {
          // The other side cancelled at the very end of the handshake, before it had this channel.
          throw cancelledByPeer("cancelled");
        } else {
          throw new DropError("corrupt", `A ${frame.type} frame arrived after the handshake`);
        }
        if (this.inbox.failure) throw this.inbox.failure;
      }
    } catch (error) {
      this.inbox.fail(error as Error);
      this.endController.abort(error);
    }
  }
}
