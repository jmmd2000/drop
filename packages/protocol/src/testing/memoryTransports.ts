import { DropError } from "../format/errors";
import { AsyncQueue } from "../session/asyncQueue";
import { MAX_UNREAD_FRAMES, type Transport } from "../session/transport";

type FrameQueue = AsyncQueue<Uint8Array<ArrayBuffer>>;

function createTransport(incoming: FrameQueue, outgoing: FrameQueue): Transport {
  return {
    async send(frame) {
      outgoing.push(frame.slice());
    },
    receive: () => incoming.next(),
    close() {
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
