import { answerRequestOverRelay, sendOverRelay, type FileSource, type TransferEvent } from "@drop/protocol/client";
import { cancelOnInterrupt } from "./cancelling";
import { openSource } from "./localFiles";
import { PEER_QUIET, printCode, printResult, printStatus, ProgressLine, SERVER_BUSY } from "./output";

function createEventHandler(files: FileSource[], progressLine: ProgressLine, onCode: (code: string) => void): (event: TransferEvent) => void {
  return event => {
    switch (event.type) {
      case "codeReady":
        onCode(event.code);
        return;
      case "waitingForServer":
        printStatus(SERVER_BUSY[event.reason]);
        return;
      case "connected":
        printStatus("Connected. Waiting for an answer.");
        return;
      case "accepted":
        printStatus("Accepted.");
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
        printResult(`${event.hash}  ${files[event.fileNumber]?.name}`);
        return;
    }
  };
}

/** Offers files under a new code, and sends them to whoever joins with it. */
export async function runSend(siteURL: string, filePaths: string[], showsQRCode: boolean, token: string | undefined): Promise<void> {
  const files = await Promise.all(filePaths.map(openSource));
  const progressLine = new ProgressLine();
  const showCode = (code: string): void => printCode({ code, siteURL, command: `drop receive ${code}`, showsQRCode });
  try {
    await sendOverRelay({ siteURL, files, token, onEvent: createEventHandler(files, progressLine, showCode), signal: cancelOnInterrupt().signal });
  } finally {
    progressLine.end();
  }
}

/** Sends files to someone who asked for them. */
export async function runAnswerRequest(siteURL: string, filePaths: string[], code: string): Promise<void> {
  const files = await Promise.all(filePaths.map(openSource));
  const progressLine = new ProgressLine();
  try {
    // Only the side that asked has a code to show.
    await answerRequestOverRelay({ siteURL, files, code, onEvent: createEventHandler(files, progressLine, () => undefined), signal: cancelOnInterrupt().signal });
  } finally {
    progressLine.end();
  }
}
