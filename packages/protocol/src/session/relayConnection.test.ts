import { afterEach, expect, test, vi } from "vitest";
import { RelayConnection } from "./relayConnection";

afterEach(() => vi.unstubAllGlobals());

/** Closes with no error event, as Safari's engine can when it is closed before it has opened. */
class QuietWebSocket extends EventTarget {
  close(): void {
    this.dispatchEvent(new Event("close"));
  }
}

test("a cancel while the socket is opening ends the wait, also when the browser reports no error", async () => {
  vi.stubGlobal("WebSocket", QuietWebSocket);
  const controller = new AbortController();
  const connecting = RelayConnection.connect("https://drop.example.com", controller.signal);
  controller.abort();
  await expect(connecting).rejects.toMatchObject({ code: "cancelled" });
});
