import { DropError } from "../format/errors";
import { AsyncQueue } from "../session/asyncQueue";
import { MAX_UNREAD_FRAMES, type Transport } from "../session/transport";

type FrameQueue = AsyncQueue<Uint8Array<ArrayBuffer>>;

function createTransport(incoming: FrameQueue, outgoing: FrameQueue): Transport {
  return {
    async send(frame) {
      // Like a socket, it knows that the other side has closed before everything that arrived has been read.
      if (outgoing.failure) throw outgoing.failure;
      outgoing.push(frame.slice());
    },
    receive: () => incoming.next(),
    async close() {
      incoming.fail(new DropError("connectionLost", "This side closed the connection"));
      outgoing.fail(new DropError("connectionLost", "The other side closed the connection"));
    },
  };
}

/** Two transports joined in memory, so what one sends the other receives. */
export function createTransportPair(): [Transport, Transport] {
  const toFirst: FrameQueue = new AsyncQueue(MAX_UNREAD_FRAMES);
  const toSecond: FrameQueue = new AsyncQueue(MAX_UNREAD_FRAMES);
  return [createTransport(toFirst, toSecond), createTransport(toSecond, toFirst)];
}
