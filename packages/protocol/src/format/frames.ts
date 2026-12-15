/** The first byte of every binary frame. */
export const FrameType = {
  control: 1,
} as const;

/**
 * The most JSON one control message can hold.
 * A whole control frame fits a 65,536 byte message
 */
export const MAX_CONTROL_JSON_BYTES = 64_000;

/** AES-GCM adds this many bytes to every message it encrypts */
export const AES_GCM_TAG_BYTES = 16;

const COUNTER_BYTES = 8;
const MAX_CONTROL_CIPHERTEXT_BYTES = MAX_CONTROL_JSON_BYTES + AES_GCM_TAG_BYTES;

export interface ControlFrame {
  type: "control";
  counter: number;
  ciphertext: Uint8Array<ArrayBuffer>;
}

/**Builds a control frame containing the type byte, the counter as 8 BE bytes, then the encrypted message */
export function encodeControlFrame(counter: number, ciphertext: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(1 + COUNTER_BYTES + ciphertext.length);
  frame[0] = FrameType.control;
  new DataView(frame.buffer).setBigUint64(1, BigInt(counter), false);
  frame.set(ciphertext, 1 + COUNTER_BYTES);
  return frame;
}

/**
 * Reads a frame from the peer. Everything in it is untrusted.
 * Throws for an unknown type or wrong sized frame.
 */
export function decodeFrame(frame: Uint8Array<ArrayBuffer>): ControlFrame {
  if (frame[0] !== FrameType.control) throw new Error(`Unknown frame type ${frame[0]}`);

  const body = frame.subarray(1);
  if (body.length < COUNTER_BYTES + AES_GCM_TAG_BYTES) throw new Error("The control frame is too short");
  if (body.length > COUNTER_BYTES + MAX_CONTROL_CIPHERTEXT_BYTES) throw new Error("The control frame is too big");

  const counter = Number(new DataView(body.buffer, body.byteOffset, body.byteLength).getBigUint64(0, false));
  return { type: "control", counter, ciphertext: body.subarray(COUNTER_BYTES) };
}
