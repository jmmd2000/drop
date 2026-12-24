import { ControlOpener, ControlSealer } from "../crypto/controlChannel";
import type { SessionKeys } from "../crypto/sessionKeys";
import { DropError } from "../format/errors";
import { decodeFrame } from "../format/frames";
import { peerMessageSchema, type PeerMessage, type PeerMessageOf } from "../format/peerMessages";
import type { Transport } from "./transport";

export type PeerRole = "sender" | "receiver";

/** The encrypted conversation with the other side, after the handshake. */
export class PeerChannel {
  private readonly transport: Transport;
  private readonly sealer: ControlSealer<PeerMessage>;
  private readonly opener: ControlOpener<PeerMessage>;

  constructor(transport: Transport, keys: SessionKeys, role: PeerRole) {
    const [ownKey, peerKey] = role === "sender" ? [keys.controlFromSender, keys.controlFromReceiver] : [keys.controlFromReceiver, keys.controlFromSender];
    this.transport = transport;
    this.sealer = new ControlSealer(ownKey);
    this.opener = new ControlOpener(peerKey, value => peerMessageSchema.parse(value));
  }

  async send(message: PeerMessage): Promise<void> {
    await this.transport.send(await this.sealer.seal(message));
  }

  async receive(): Promise<PeerMessage> {
    const frame = decodeFrame(await this.transport.receive());
    if (frame.type !== "control") throw new DropError("corrupt", `A ${frame.type} frame arrived when a message was due`);
    return this.opener.open(frame);
  }

  /** Waits for the one type of message that can come next. */
  async expect<Type extends PeerMessage["type"]>(type: Type): Promise<PeerMessageOf<Type>> {
    const message = await this.receive();
    if (!isMessageOf(message, type)) throw new DropError("corrupt", `A ${message.type} message arrived when ${type} was due`);
    return message;
  }
}

function isMessageOf<Type extends PeerMessage["type"]>(message: PeerMessage, type: Type): message is PeerMessageOf<Type> {
  return message.type === type;
}
