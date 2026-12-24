import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { WebSocket } from "ws";
import { SpeedLimit } from "../limits/speedLimit";
import { HOLD_ABOVE_BYTES, Pipe } from "./pipe";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function createSource() {
  return {
    isPaused: false,
    pause() {
      this.isPaused = true;
    },
    resume() {
      this.isPaused = false;
    },
  };
}

/** A destination that keeps everything until it's told to take it. */
function createDestination() {
  const sentCallbacks: (() => void)[] = [];
  return {
    bufferedAmount: 0,
    send(message: Buffer, _options: unknown, onSent: () => void) {
      this.bufferedAmount += message.length;
      sentCallbacks.push(onSent);
    },
    takeAll() {
      this.bufferedAmount = 0;
      sentCallbacks.splice(0).forEach(onSent => onSent());
    },
  };
}

const message = Buffer.alloc(HOLD_ABOVE_BYTES + 1);

function holdForBothReasons() {
  const source = createSource();
  const destination = createDestination();
  // One message takes about a second at this speed.
  const speedLimit = new SpeedLimit(HOLD_ABOVE_BYTES, () => Date.now());
  const pipe = new Pipe(source as unknown as WebSocket, destination as unknown as WebSocket, [speedLimit]);
  pipe.forward(message);
  expect(source.isPaused).toBe(true);
  return { source, destination, pipe };
}

test("a source held for both reasons stays held when only the destination has caught up", () => {
  const { source, destination } = holdForBothReasons();
  destination.takeAll();
  expect(source.isPaused).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(source.isPaused).toBe(false);
});

test("a source held for both reasons stays held when only the speed limit has passed", () => {
  const { source, destination } = holdForBothReasons();
  vi.advanceTimersByTime(1000);
  expect(source.isPaused).toBe(true);
  destination.takeAll();
  expect(source.isPaused).toBe(false);
});

test("a stopped pipe lets go of its source at once", () => {
  const { source, pipe } = holdForBothReasons();
  pipe.stop();
  expect(source.isPaused).toBe(false);
});
