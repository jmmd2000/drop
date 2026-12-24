import { ControlOpener, ControlSealer } from "../crypto/controlChannel";
import type { SessionKeys } from "../crypto/sessionKeys";
import { DropError } from "../format/errors";
import { decodeFrame, type ChunkFrame } from "../format/frames";
import { peerMessageSchema, type PeerMessage, type PeerMessageOf } from "../format/peerMessages";
import type { Transport } from "./transport";

export type PeerRole = "sender" | "receiver";

/** Checks that a message is the one type that can come next. */
export function requireType<Type extends PeerMessage["type"]>(message: PeerMessage, type: Type): PeerMessageOf<Type> {
  if (!isMessageOf(message, type)) throw new DropError("corrupt", `A ${message.type} message arrived when ${type} was due`);
  return message;
}

function isMessageOf<Type extends PeerMessage["type"]>(message: PeerMessage, type: Type): message is PeerMessageOf<Type> {
  return message.type === type;
}

/** The encrypted conversation with the other side, after the handshake. */
export class PeerChannel {
  /** Encrypts file data, in one direction only. */
  readonly dataKey: CryptoKey;
  private readonly transport: Transport;
  private readonly sealer: ControlSealer<PeerMessage>;
  private readonly opener: ControlOpener<PeerMessage>;

  constructor(transport: Transport, keys: SessionKeys, role: PeerRole) {
    const [ownKey, peerKey] = role === "sender" ? [keys.controlFromSender, keys.controlFromReceiver] : [keys.controlFromReceiver, keys.controlFromSender];
    this.dataKey = keys.data;
    this.transport = transport;
    this.sealer = new ControlSealer(ownKey);
    this.opener = new ControlOpener(peerKey, value => peerMessageSchema.parse(value));
  }

  async send(message: PeerMessage): Promise<void> {
    await this.transport.send(await this.sealer.seal(message));
  }

  /** Sends a chunk that is already encrypted. */
  async sendChunk(frame: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.transport.send(frame);
  }

  async receive(): Promise<PeerMessage> {
    const frame = decodeFrame(await this.transport.receive());
    if (frame.type !== "control") throw new DropError("corrupt", `A ${frame.type} frame arrived when a message was due`);
    return this.opener.open(frame);
  }

  async receiveChunk(): Promise<ChunkFrame> {
    const frame = decodeFrame(await this.transport.receive());
    if (frame.type !== "chunk") throw new DropError("corrupt", `A ${frame.type} frame arrived when a chunk was due`);
    return frame;
  }

  /** Waits for the one type of message that can come next. */
  async expect<Type extends PeerMessage["type"]>(type: Type): Promise<PeerMessageOf<Type>> {
    return requireType(await this.receive(), type);
  }
}
