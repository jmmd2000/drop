import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { chunkLength, countChunks } from "../format/chunks";
import { DropError } from "../format/errors";
import { AES_GCM_TAG_BYTES, encodeChunkFrame, encodeChunkPosition, type ChunkFrame, type ChunkPosition } from "../format/frames";

const CHUNK_AAD_LABEL = utf8ToBytes("drop/1/chunk");

/** The nonce is the file number, then the chunk number, so no two chunks in a session share one. */
function chunkEncryption(position: ChunkPosition): AesGcmParams {
  const encodedPosition = encodeChunkPosition(position);
  return { name: "AES-GCM", iv: encodedPosition.slice(0, 12), additionalData: concatBytes(CHUNK_AAD_LABEL, encodedPosition) };
}

/** The parts that sealing and opening share: which chunk is next, and the hash of the file so far. */
class ChunkSequence {
  private readonly fileNumber: number;
  private readonly fileSize: number;
  private readonly chunkCount: number;
  private readonly hash = sha256.create();
  private nextChunkNumber = 0;

  constructor(fileNumber: number, fileSize: number) {
    this.fileNumber = fileNumber;
    this.fileSize = fileSize;
    this.chunkCount = countChunks(fileSize);
  }

  get isComplete(): boolean {
    return this.nextChunkNumber === this.chunkCount;
  }

  /** The next chunk's place and size. It moves on at once, so no place is ever given out twice. */
  takeNext(): { position: ChunkPosition; length: number } {
    if (this.isComplete) throw new DropError("corrupt", "The file has more chunks than its size allows");
    const chunkNumber = this.nextChunkNumber;
    this.nextChunkNumber += 1;
    return {
      position: { fileNumber: this.fileNumber, chunkNumber, isLast: chunkNumber === this.chunkCount - 1 },
      length: chunkLength(this.fileSize, chunkNumber),
    };
  }

  addToHash(chunk: Uint8Array): void {
    this.hash.update(chunk);
  }

  finish(): string {
    if (!this.isComplete) throw new DropError("corrupt", "The file has fewer chunks than its size needs");
    return bytesToHex(this.hash.digest());
  }
}

/**
 * Encrypts one file's chunks in order. Await each seal before the next one.
 * Use one sealer per file number in a session. A second one would repeat nonces.
 */
export class FileSealer {
  private readonly key: CryptoKey;
  private readonly sequence: ChunkSequence;

  constructor(key: CryptoKey, fileNumber: number, fileSize: number) {
    this.key = key;
    this.sequence = new ChunkSequence(fileNumber, fileSize);
  }

  /** Fails with `fileChanged` if the chunk isn't the next one that the file's size calls for. */
  async seal(chunk: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
    if (this.sequence.isComplete) throw new DropError("fileChanged", "The file is bigger than it was");
    const { position, length } = this.sequence.takeNext();
    if (chunk.length !== length) throw new DropError("fileChanged", "The file is not the size it was");
    this.sequence.addToHash(chunk);
    const ciphertext = await crypto.subtle.encrypt(chunkEncryption(position), this.key, chunk);
    return encodeChunkFrame(position, new Uint8Array(ciphertext));
  }

  /** The file's SHA-256 as hex. Fails with `fileChanged` if the file ended early. */
  finish(): string {
    if (!this.sequence.isComplete) throw new DropError("fileChanged", "The file is smaller than it was");
    return this.sequence.finish();
  }
}

/**
 * Decrypts one file's chunks, and accepts only the next chunk each time. Await each open before the next one.
 * Any error means the file can't be trusted, so the caller must throw it away.
 */
export class FileOpener {
  private readonly key: CryptoKey;
  private readonly sequence: ChunkSequence;

  constructor(key: CryptoKey, fileNumber: number, fileSize: number) {
    this.key = key;
    this.sequence = new ChunkSequence(fileNumber, fileSize);
  }

  get isComplete(): boolean {
    return this.sequence.isComplete;
  }

  async open(frame: ChunkFrame): Promise<Uint8Array<ArrayBuffer>> {
    const { position, length } = this.sequence.takeNext();
    const { fileNumber, chunkNumber, isLast } = frame.position;
    if (fileNumber !== position.fileNumber || chunkNumber !== position.chunkNumber) throw new DropError("corrupt", "A chunk arrived out of order");
    if (isLast !== position.isLast) throw new DropError("corrupt", "A chunk is wrongly marked as the last, or isn't marked when it should be");
    if (frame.ciphertext.length !== length + AES_GCM_TAG_BYTES) throw new DropError("corrupt", "A chunk is the wrong size");

    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt(chunkEncryption(position), this.key, frame.ciphertext);
    } catch (error) {
      throw new DropError("corrupt", "A chunk failed its check", { cause: error });
    }
    const chunk = new Uint8Array(plaintext);
    this.sequence.addToHash(chunk);
    return chunk;
  }

  /** The file's SHA-256 as hex. Throws if any chunk is missing. */
  finish(): string {
    return this.sequence.finish();
  }
}
