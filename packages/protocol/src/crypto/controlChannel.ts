import { utf8ToBytes } from "@noble/hashes/utils.js";
import { DropError } from "../format/errors";
import { encodeControlFrame, MAX_CONTROL_JSON_BYTES, type ControlFrame } from "../format/frames";

const CONTROL_AAD = utf8ToBytes("drop/1/control");

function controlNonce(counter: number): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(12);
  new DataView(nonce.buffer).setBigUint64(4, BigInt(counter), false);
  return nonce;
}

/**
 * Encrypts control messages for one direction. Each message takes the next counter.
 * Await each seal before you send its frame, so frames go out in counter order.
 */
export class ControlSealer<Message> {
  private readonly key: CryptoKey;
  private nextCounter = 0;

  constructor(key: CryptoKey) {
    this.key = key;
  }

  /** Throws if the message is too big for one frame. */
  async seal(message: Message): Promise<Uint8Array<ArrayBuffer>> {
    const plaintext = utf8ToBytes(JSON.stringify(message));
    if (plaintext.length > MAX_CONTROL_JSON_BYTES) throw new Error("The message is too big for one frame");
    const counter = this.nextCounter;
    this.nextCounter += 1;
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: controlNonce(counter), additionalData: CONTROL_AAD }, this.key, plaintext);
    return encodeControlFrame(counter, new Uint8Array(ciphertext));
  }
}

/**
 * Decrypts control messages for one direction, and accepts only the next counter.
 * Any error means the message can't be trusted, so the caller must end the session.
 */
export class ControlOpener<Message> {
  private readonly key: CryptoKey;
  private readonly parse: (value: unknown) => Message;
  private nextCounter = 0;

  constructor(key: CryptoKey, parse: (value: unknown) => Message) {
    this.key = key;
    this.parse = parse;
  }

  async open(frame: ControlFrame): Promise<Message> {
    if (frame.counter !== this.nextCounter) throw new DropError("corrupt", "A control message arrived out of order");
    // Moves on before the await, so a copy of this frame opened at the same moment fails the check above.
    this.nextCounter += 1;

    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: controlNonce(frame.counter), additionalData: CONTROL_AAD }, this.key, frame.ciphertext);
    } catch (error) {
      throw new DropError("corrupt", "A control message failed its check", { cause: error });
    }

    try {
      return this.parse(JSON.parse(new TextDecoder().decode(plaintext)));
    } catch (error) {
      throw new DropError("corrupt", "A control message is not one this side can read", { cause: error });
    }
  }
}
