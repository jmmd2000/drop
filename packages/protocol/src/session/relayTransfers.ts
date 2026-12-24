import { createCode, parseCode } from "../format/code";
import { DropError } from "../format/errors";
import type { FileSource } from "./files";
import { receiveFiles, type ReceiveOptions } from "./receiving";
import { RelayConnection } from "./relayConnection";
import { checkFilesCanBeOffered, sendFiles, type SendOptions } from "./sending";

export interface RelaySendOptions extends Pick<SendOptions, "onEvent"> {
  /** The site's address, such as https://drop.example.com. */
  siteURL: string;
  files: FileSource[];
}

/** Gets a code from the server, waits for someone to join, and sends them the files. */
export async function sendOverRelay({ siteURL, files, onEvent }: RelaySendOptions): Promise<void> {
  checkFilesCanBeOffered(files);
  const connection = await RelayConnection.connect(siteURL);
  try {
    const { roomNumber, expiresInMs } = await connection.claim();
    const code = createCode(roomNumber);
    onEvent({ type: "codeReady", code, expiresInMs });
    await connection.waitForPeer();
    await sendFiles({ transport: connection, code, files, onEvent });
  } finally {
    connection.close();
  }
}

export interface RelayReceiveOptions extends Pick<ReceiveOptions, "decide" | "onEvent"> {
  /** The site's address, such as https://drop.example.com. */
  siteURL: string;
  code: string;
}

/** Joins the sender with this code and receives its files. Resolves with false if they were declined. */
export async function receiveOverRelay({ siteURL, code, decide, onEvent }: RelayReceiveOptions): Promise<boolean> {
  // Checked first, because joining with a bad code would use up the room number.
  const parsed = parseCode(code);
  if (!parsed.ok) throw new DropError("invalidCode", "The code is not valid");

  const connection = await RelayConnection.connect(siteURL);
  try {
    await connection.join(parsed.roomNumber);
    return await receiveFiles({ transport: connection, code: parsed.code, decide, onEvent });
  } finally {
    connection.close();
  }
}
