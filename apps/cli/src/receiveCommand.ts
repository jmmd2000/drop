import { createInterface } from "node:readline";
import { formatBytes, receiveOverRelay, requestOverRelay, totalSize, type OfferedFile, type RelayReceiveOptions, type SinkFactory, type TransferEvent } from "@drop/protocol/client";
import { cancelOnInterrupt } from "./cancelling";
import { createFileSink } from "./localFiles";
import { PEER_QUIET, printCode, printResult, printStatus, ProgressLine, SERVER_BUSY } from "./output";

/** Asks a question that needs a yes. Anything else is a no, and so is closing the input or aborting the signal. */
function askYesNo(question: string, signal: AbortSignal, onInterrupt: () => void): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  // The terminal takes Ctrl-C for itself while it asks, so this passes it on.
  terminal.on("SIGINT", onInterrupt);
  signal.addEventListener("abort", () => terminal.close(), { once: true });
  return new Promise(resolve => {
    terminal.once("close", () => resolve(false));
    terminal.question(`${question} [y/N] `, answer => {
      resolve(/^y(es)?$/i.test(answer.trim()));
      terminal.close();
    });
  });
}

function printOffer(files: OfferedFile[]): void {
  for (const file of files) {
    printStatus(`  ${file.name}  ${formatBytes(file.size)}`);
  }
}

type ReceiveCallbacks = Pick<RelayReceiveOptions, "decide" | "onEvent" | "signal">;

/** Receives files into the current folder. The callbacks do that work, and `receive` picks how the two sides meet. */
async function saveReceivedFiles(acceptWithoutAsking: boolean, onCode: (code: string) => void, receive: (callbacks: ReceiveCallbacks) => Promise<boolean>): Promise<void> {
  // Checked before the two sides meet, because that uses up the code.
  if (!acceptWithoutAsking && !process.stdin.isTTY) throw new Error("There is no terminal to ask in. Add --yes to accept the files without asking.");

  const cancellation = cancelOnInterrupt();
  const progressLine = new ProgressLine();
  const savedPaths: string[] = [];
  const createSink: SinkFactory = file => createFileSink(".", file.name, savedPath => savedPaths.push(savedPath));

  const decide = async (files: OfferedFile[], signal: AbortSignal): Promise<SinkFactory | null> => {
    printOffer(files);
    const question = files.length === 1 ? "Accept this file?" : `Accept these ${files.length} files, ${formatBytes(totalSize(files))}?`;
    return acceptWithoutAsking || (await askYesNo(question, signal, () => cancellation.abort())) ? createSink : null;
  };

  const onEvent = (event: TransferEvent): void => {
    switch (event.type) {
      case "codeReady":
        onCode(event.code);
        return;
      case "waitingForServer":
        printStatus(SERVER_BUSY[event.reason]);
        return;
      case "progress":
        progressLine.draw(event);
        return;
      case "peerQuiet":
        progressLine.end();
        printStatus(PEER_QUIET);
        return;
      case "fileFinished":
        progressLine.end();
        printResult(`${event.hash}  ${savedPaths[event.fileNumber]}`);
        return;
      case "connected":
      case "accepted":
        // The offer comes next, and then the progress. They say the same.
        return;
    }
  };

  try {
    const isAccepted = await receive({ decide, onEvent, signal: cancellation.signal });
    if (!isAccepted) printStatus("Declined.");
  } finally {
    progressLine.end();
  }
}

/** Joins a sender and saves its files in the current folder. */
export async function runReceive(siteURL: string, code: string, acceptWithoutAsking: boolean): Promise<void> {
  // Only the side that made the code has one to show.
  await saveReceivedFiles(
    acceptWithoutAsking,
    () => undefined,
    callbacks => receiveOverRelay({ siteURL, code, ...callbacks })
  );
}

/** Asks for files, and saves what someone sends in the current folder. */
export async function runRequest(siteURL: string, showsQRCode: boolean, acceptWithoutAsking: boolean, token: string | undefined): Promise<void> {
  await saveReceivedFiles(
    acceptWithoutAsking,
    code => printCode({ code, siteURL, command: `drop send <files> --to ${code}`, showsQRCode }),
    callbacks => requestOverRelay({ siteURL, token, ...callbacks })
  );
}
