import { sendOverRelay, type TransferEvent } from "@drop/protocol/client";
import { cancelOnInterrupt } from "./cancelling";
import { openSource } from "./localFiles";
import { PEER_QUIET, printResult, printStatus, ProgressLine } from "./output";
import { printQRCode } from "./terminalQRCode";

/** Offers files under a new code, and sends them to whoever joins with it. */
export async function runSend(siteURL: string, filePaths: string[], showsQRCode: boolean, token: string | undefined): Promise<void> {
  const files = await Promise.all(filePaths.map(openSource));
  const progressLine = new ProgressLine();

  const handleEvent = (event: TransferEvent): void => {
    switch (event.type) {
      case "codeReady":
        printResult(event.code);
        printStatus(`On the other device, run: drop receive ${event.code}`);
        printStatus(`Or open ${siteURL}/#${event.code}`);
        if (showsQRCode) printQRCode(`${siteURL}/#${event.code}`);
        return;
      case "waitingForServer":
        // Only a receiver waits for the server.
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

  try {
    await sendOverRelay({ siteURL, files, token, onEvent: handleEvent, signal: cancelOnInterrupt().signal });
  } finally {
    progressLine.end();
  }
}
