import { createCode, parseCode } from "../format/code";
import { DropError } from "../format/errors";
import { runCancellable, waitFor } from "./cancelling";
import type { FileSource, RetryReason } from "./files";
import { receiveFiles, type ReceiveOptions } from "./receiving";
import { RelayConnection } from "./relayConnection";
import { checkFilesCanBeOffered, sendFiles, type SendOptions } from "./sending";
import { DEFAULT_TIME_LIMITS } from "./timeLimits";

export interface RelaySendOptions extends Pick<SendOptions, "onEvent" | "signal" | "timeLimits"> {
  /** The site's address, such as https://drop.example.com. */
  siteURL: string;
  files: FileSource[];
  /** Proves who is sending. A browser leaves it out, because its cookie does that. */
  token?: string;
}

/** Makes a code to share, and resolves with it once someone has joined. */
async function waitForReceiver(connection: RelayConnection, token: string | undefined, onEvent: SendOptions["onEvent"]): Promise<string> {
  const { roomNumber, expiresInMs } = await connection.claim(token);
  const code = createCode(roomNumber);
  onEvent({ type: "codeReady", code, expiresInMs });
  await connection.waitForPeer();
  return code;
}

/** Gets a code from the server, waits for someone to join, and sends them the files. */
export async function sendOverRelay({ siteURL, files, token, onEvent, signal, timeLimits }: RelaySendOptions): Promise<void> {
  checkFilesCanBeOffered(files);
  const connection = await RelayConnection.connect(siteURL, signal);
  try {
    const code = await runCancellable(
      signal,
      () => void connection.close(),
      () => waitForReceiver(connection, token, onEvent)
    );
    await sendFiles({ transport: connection, code, files, onEvent, signal, timeLimits });
  } finally {
    void connection.close();
  }
}

export interface RelayReceiveOptions extends Pick<ReceiveOptions, "decide" | "onEvent" | "signal" | "timeLimits"> {
  /** The site's address, such as https://drop.example.com. */
  siteURL: string;
  code: string;
}

function retryReasonOf(error: unknown): RetryReason | null {
  if (!(error instanceof DropError)) return null;
  return error.code === "busy" || error.code === "rateLimited" ? error.code : null;
}

/** Joins a room, and keeps trying while the server has no space. A server that is full doesn't touch the room, so its code still works. */
async function joinWhenPossible(roomNumber: string, { siteURL, onEvent, signal, timeLimits }: RelayReceiveOptions): Promise<RelayConnection> {
  const { retryMs, giveUpMs } = { ...DEFAULT_TIME_LIMITS, ...timeLimits };
  const lastTryAt = performance.now() + giveUpMs - retryMs;
  let lastReason: RetryReason | null = null;

  while (true) {
    const connection = await RelayConnection.connect(siteURL, signal);
    try {
      await runCancellable(
        signal,
        () => void connection.close(),
        () => connection.join(roomNumber)
      );
      return connection;
    } catch (error) {
      void connection.close();
      const reason = retryReasonOf(error);
      if (!reason || performance.now() > lastTryAt) throw error;
      if (reason !== lastReason) onEvent({ type: "waitingForServer", reason });
      lastReason = reason;
    }
    await waitFor(retryMs, signal);
  }
}

/** Joins the sender with this code and receives its files. Resolves with false if they were declined. */
export async function receiveOverRelay(options: RelayReceiveOptions): Promise<boolean> {
  // Checked first, because joining with a bad code would use up the room number.
  const parsed = parseCode(options.code);
  if (!parsed.ok) throw new DropError("invalidCode", "The code is not valid");

  const connection = await joinWhenPossible(parsed.roomNumber, options);
  return receiveFiles({ ...options, transport: connection, code: parsed.code });
}
