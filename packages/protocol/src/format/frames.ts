import { DropError } from "./errors";

/** The first byte of every binary frame. */
export const FrameType = {
  control: 1,
  chunk: 2,
  publicValue: 3,
  confirmation: 4,
  wrongCode: 5,
  cancelled: 6,
} as const;

/**
 * The most JSON one control message can hold.
 * A whole control frame fits a 65,536 byte message
 */
export const MAX_CONTROL_JSON_BYTES = 64_000;

/** AES-GCM adds this many bytes to every message it encrypts */
export const AES_GCM_TAG_BYTES = 16;

/** The most file data one chunk can hold. Every chunk of a file but the last is exactly this size. */
export const CHUNK_BYTES = 64_000;

/** An uncompressed P-256 point. */
const PUBLIC_VALUE_BYTES = 65;
/** An HMAC-SHA256. */
const CONFIRMATION_BYTES = 32;

const COUNTER_BYTES = 8;
const FILE_NUMBER_BYTES = 4;
const CHUNK_NUMBER_BYTES = 8;
const CHUNK_POSITION_BYTES = FILE_NUMBER_BYTES + CHUNK_NUMBER_BYTES + 1;

/** The size of the biggest frame, which is a full chunk. */
export const MAX_FRAME_BYTES = 1 + CHUNK_POSITION_BYTES + CHUNK_BYTES + AES_GCM_TAG_BYTES;

const MAX_CONTROL_CIPHERTEXT_BYTES = MAX_CONTROL_JSON_BYTES + AES_GCM_TAG_BYTES;

export interface ControlFrame {
  type: "control";
  counter: number;
  ciphertext: Uint8Array<ArrayBuffer>;
}

/** Where a chunk belongs. Files and chunks are both counted from 0. */
export interface ChunkPosition {
  fileNumber: number;
  chunkNumber: number;
  isLast: boolean;
}

export interface ChunkFrame {
  type: "chunk";
  position: ChunkPosition;
  ciphertext: Uint8Array<ArrayBuffer>;
}

/** One side's half of the key exchange. */
export interface PublicValueFrame {
  type: "publicValue";
  value: Uint8Array<ArrayBuffer>;
}

/** Proof that one side worked out the same key. */
export interface ConfirmationFrame {
  type: "confirmation";
  mac: Uint8Array<ArrayBuffer>;
}

/** Tells the receiver that its confirmation didn't match. */
export interface WrongCodeFrame {
  type: "wrongCode";
}

/** Says that a person cancelled during the handshake, when there are no keys to encrypt a message with yet. */
export interface CancelledFrame {
  type: "cancelled";
}

export type Frame = ControlFrame | ChunkFrame | PublicValueFrame | ConfirmationFrame | WrongCodeFrame | CancelledFrame;

function encodeSimpleFrame(type: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(1 + body.length);
  frame[0] = type;
  frame.set(body, 1);
  return frame;
}

export function encodePublicValueFrame(value: Uint8Array): Uint8Array<ArrayBuffer> {
  return encodeSimpleFrame(FrameType.publicValue, value);
}

export function encodeConfirmationFrame(mac: Uint8Array): Uint8Array<ArrayBuffer> {
  return encodeSimpleFrame(FrameType.confirmation, mac);
}

export function encodeWrongCodeFrame(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(FrameType.wrongCode);
}

export function encodeCancelledFrame(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(FrameType.cancelled);
}

/** Builds a control frame containing the type byte, the counter as 8 BE bytes, then the encrypted message */
export function encodeControlFrame(counter: number, ciphertext: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(1 + COUNTER_BYTES + ciphertext.length);
  frame[0] = FrameType.control;
  new DataView(frame.buffer).setBigUint64(1, BigInt(counter), false);
  frame.set(ciphertext, 1 + COUNTER_BYTES);
  return frame;
}

/** The file number as 4 BE bytes, the chunk number as 8 BE bytes, then 1 for the last chunk or 0 for any other. */
export function encodeChunkPosition(position: ChunkPosition): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(CHUNK_POSITION_BYTES);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, position.fileNumber, false);
  view.setBigUint64(FILE_NUMBER_BYTES, BigInt(position.chunkNumber), false);
  view.setUint8(FILE_NUMBER_BYTES + CHUNK_NUMBER_BYTES, position.isLast ? 1 : 0);
  return bytes;
}

/** Builds a chunk frame containing the type byte, the chunk's position, then the encrypted file data */
export function encodeChunkFrame(position: ChunkPosition, ciphertext: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(1 + CHUNK_POSITION_BYTES + ciphertext.length);
  frame[0] = FrameType.chunk;
  frame.set(encodeChunkPosition(position), 1);
  frame.set(ciphertext, 1 + CHUNK_POSITION_BYTES);
  return frame;
}

function decodeControlBody(body: Uint8Array<ArrayBuffer>): ControlFrame {
  if (body.length < COUNTER_BYTES + AES_GCM_TAG_BYTES) throw new DropError("corrupt", "The control frame is too short");
  if (body.length > COUNTER_BYTES + MAX_CONTROL_CIPHERTEXT_BYTES) throw new DropError("corrupt", "The control frame is too big");

  const counter = Number(new DataView(body.buffer, body.byteOffset, body.byteLength).getBigUint64(0, false));
  return { type: "control", counter, ciphertext: body.subarray(COUNTER_BYTES) };
}

function decodeChunkBody(body: Uint8Array<ArrayBuffer>): ChunkFrame {
  if (body.length < CHUNK_POSITION_BYTES + AES_GCM_TAG_BYTES) throw new DropError("corrupt", "The chunk frame is too short");
  if (body.length > CHUNK_POSITION_BYTES + CHUNK_BYTES + AES_GCM_TAG_BYTES) throw new DropError("corrupt", "The chunk frame is too big");

  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const lastByte = view.getUint8(FILE_NUMBER_BYTES + CHUNK_NUMBER_BYTES);
  if (lastByte > 1) throw new DropError("corrupt", "The chunk frame's last-chunk byte is not 0 or 1");

  const position = {
    fileNumber: view.getUint32(0, false),
    chunkNumber: Number(view.getBigUint64(FILE_NUMBER_BYTES, false)),
    isLast: lastByte === 1,
  };
  return { type: "chunk", position, ciphertext: body.subarray(CHUNK_POSITION_BYTES) };
}

function checkLength(body: Uint8Array, length: number): void {
  if (body.length !== length) throw new DropError("corrupt", "A handshake frame is the wrong size");
}

/**
 * Reads a frame from the peer. Everything in it is untrusted.
 * Throws for an unknown type or wrong sized frame.
 */
export function decodeFrame(frame: Uint8Array<ArrayBuffer>): Frame {
  const body = frame.subarray(1);
  switch (frame[0]) {
    case FrameType.control:
      return decodeControlBody(body);
    case FrameType.chunk:
      return decodeChunkBody(body);
    case FrameType.publicValue:
      checkLength(body, PUBLIC_VALUE_BYTES);
      return { type: "publicValue", value: body };
    case FrameType.confirmation:
      checkLength(body, CONFIRMATION_BYTES);
      return { type: "confirmation", mac: body };
    case FrameType.wrongCode:
      checkLength(body, 0);
      return { type: "wrongCode" };
    case FrameType.cancelled:
      checkLength(body, 0);
      return { type: "cancelled" };
    case undefined:
    default:
      throw new DropError("corrupt", `Unknown frame type ${frame[0]}`);
  }
}
