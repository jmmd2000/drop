import { SEND_WINDOW_CHUNKS } from "./sendWindow";

/** The most frames a transport holds unread: a full send window, and room for control messages. */
export const MAX_UNREAD_FRAMES = SEND_WINDOW_CHUNKS + 64;

/** A path to the peer that carries frames in order. The session doesn't know what is behind it. */
export interface Transport {
  /** Resolves when the frame is on its way and there is room for another. */
  send(frame: Uint8Array<ArrayBuffer>): Promise<void>;
  /** The next frame from the peer. Fails with a DropError once the path is gone and every frame has been read. */
  receive(): Promise<Uint8Array<ArrayBuffer>>;
  /**
   * Any send or receive that is still waiting fails. Resolves once the frames that were already sent have gone out,
   * which can take long on a slow path.
   */
  close(): Promise<void>;
}
