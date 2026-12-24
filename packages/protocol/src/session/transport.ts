/** A path to the peer that carries frames in order. The session doesn't know what is behind it. */
export interface Transport {
  /** Resolves when the frame is on its way and there is room for another. */
  send(frame: Uint8Array<ArrayBuffer>): Promise<void>;
  /** The next frame from the peer. Fails with a DropError once the path is gone and every frame has been read. */
  receive(): Promise<Uint8Array<ArrayBuffer>>;
  close(): void;
}
