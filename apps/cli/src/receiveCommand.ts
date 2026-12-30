import { createInterface } from "node:readline";
import { formatBytes, receiveOverRelay, totalSize, type OfferedFile, type RetryReason, type SinkFactory, type TransferEvent } from "@drop/protocol/client";
import { cancelOnInterrupt } from "./cancelling";
import { createFileSink } from "./localFiles";
import { PEER_QUIET, printResult, printStatus, ProgressLine } from "./output";

const WAITING_REASONS: Record<RetryReason, string> = {
  busy: "The server is busy.",
  rateLimited: "There were too many tries to join.",
};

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

/** Joins a sender and saves its files in the current folder. */
export async function runReceive(siteURL: string, code: string, acceptWithoutAsking: boolean): Promise<void> {
  // Checked before joining, because joining uses up the code.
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

  const handleEvent = (event: TransferEvent): void => {
    if (event.type === "waitingForServer") {
      printStatus(`${WAITING_REASONS[event.reason]} Still trying. The code still works.`);
    } else if (event.type === "progress") {
      progressLine.draw(event);
    } else if (event.type === "peerQuiet") {
      progressLine.end();
      printStatus(PEER_QUIET);
    } else if (event.type === "fileFinished") {
      progressLine.end();
      printResult(`${event.hash}  ${savedPaths[event.fileNumber]}`);
    }
  };

  try {
    const isAccepted = await receiveOverRelay({ siteURL, code, decide, onEvent: handleEvent, signal: cancellation.signal });
    if (!isAccepted) printStatus("Declined.");
  } finally {
    progressLine.end();
  }
}
