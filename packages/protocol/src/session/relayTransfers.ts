import { createCode, parseCode } from "../format/code";
import { DropError } from "../format/errors";
import type { TransferRole } from "../format/serverMessages";
import { runCancellable, waitFor } from "./cancelling";
import type { RetryReason } from "./files";
import { receiveFiles, type ReceiveOptions } from "./receiving";
import { RelayConnection } from "./relayConnection";
import { checkFilesCanBeOffered, sendFiles, type SendOptions } from "./sending";
import { DEFAULT_TIME_LIMITS } from "./timeLimits";

interface RelayOptions extends Pick<SendOptions, "onEvent" | "signal" | "timeLimits"> {
  /** The site's address, such as https://drop.example.com. */
  siteURL: string;
}

interface ClaimOptions extends RelayOptions {
  /** Proves who is asking. A browser leaves it out, because its cookie does that. */
  token?: string;
}

interface JoinOptions extends RelayOptions {
  code: string;
}

type FilesToSend = Pick<SendOptions, "files">;
type FilesToGet = Pick<ReceiveOptions, "decide">;

/** What both sides have once they are connected through the server. */
type Met = Pick<SendOptions, "transport" | "code" | "onOutcome">;

/** Makes a code to share, waits for someone to join with it, and runs the transfer. */
async function claimAndRun<Result>(role: TransferRole, { siteURL, token, onEvent, signal }: ClaimOptions, run: (met: Met) => Promise<Result>): Promise<Result> {
  const connection = await RelayConnection.connect(siteURL, signal);
  try {
    const code = await runCancellable(
      signal,
      () => void connection.close(),
      () => waitForPeer(connection, role, token, onEvent)
    );
    return await run({ transport: connection, code, onOutcome: outcome => connection.report(outcome) });
  } finally {
    void connection.close();
  }
}

async function waitForPeer(connection: RelayConnection, role: TransferRole, token: string | undefined, onEvent: RelayOptions["onEvent"]): Promise<string> {
  const { roomNumber, expiresInMs } = await connection.claim(role, token);
  const code = createCode(roomNumber);
  onEvent({ type: "codeReady", code, expiresInMs });
  await connection.waitForPeer();
  return code;
}

/** Joins with a code that someone shared. */
async function join(role: TransferRole, options: JoinOptions): Promise<Met> {
  // Checked first, because joining with a bad code would use up the room number.
  const parsed = parseCode(options.code);
  if (!parsed.ok) throw new DropError("invalidCode", "The code is not valid");
  return { transport: await joinWhenPossible(parsed.roomNumber, role, options), code: parsed.code };
}

function retryReasonOf(error: unknown): RetryReason | null {
  if (!(error instanceof DropError)) return null;
  return error.code === "busy" || error.code === "rateLimited" ? error.code : null;
}

/** Joins a room, and keeps trying while the server has no space. A server that is full doesn't touch the room, so its code still works. */
async function joinWhenPossible(roomNumber: string, role: TransferRole, { siteURL, onEvent, signal, timeLimits }: JoinOptions): Promise<RelayConnection> {
  const { retryMs, giveUpMs } = { ...DEFAULT_TIME_LIMITS, ...timeLimits };
  const lastTryAt = performance.now() + giveUpMs - retryMs;
  let lastReason: RetryReason | null = null;

  while (true) {
    const connection = await RelayConnection.connect(siteURL, signal);
    try {
      await runCancellable(
        signal,
        () => void connection.close(),
        () => connection.join(roomNumber, role)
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

export type RelaySendOptions = ClaimOptions & FilesToSend;
export type RelayReceiveOptions = JoinOptions & FilesToGet;
export type RelayRequestOptions = ClaimOptions & FilesToGet;
export type RelayAnswerOptions = JoinOptions & FilesToSend;

/** Gets a code from the server, waits for someone to join, and sends them the files. */
export async function sendOverRelay(options: RelaySendOptions): Promise<void> {
  checkFilesCanBeOffered(options.files);
  await claimAndRun("sender", options, met => sendFiles({ ...options, ...met }));
}

/** Joins the sender with this code and receives its files. Resolves with false if they were declined. */
export async function receiveOverRelay(options: RelayReceiveOptions): Promise<boolean> {
  return receiveFiles({ ...options, ...(await join("receiver", options)) });
}

/** Asks for files: gets a code from the server, waits for someone to join, and receives what they send. Resolves with false if it was declined. */
export async function requestOverRelay(options: RelayRequestOptions): Promise<boolean> {
  return claimAndRun("receiver", options, met => receiveFiles({ ...options, ...met }));
}

/** Joins the person who asked for files with this code, and sends them. */
export async function answerRequestOverRelay(options: RelayAnswerOptions): Promise<void> {
  checkFilesCanBeOffered(options.files);
  await sendFiles({ ...options, ...(await join("sender", options)) });
}
