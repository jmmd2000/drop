import { version } from "../../../package.json";
import { parseCommand, USAGE, type Command } from "./arguments";
import { messageForError } from "./errorMessages";
import { printResult, printStatus } from "./output";
import { runReceive } from "./receiveCommand";
import { runSend } from "./sendCommand";

async function runCommand(command: Command): Promise<void> {
  switch (command.name) {
    case "help":
      printResult(USAGE);
      return;
    case "version":
      printResult(version);
      return;
    case "send":
      await runSend(command.siteURL, command.filePaths);
      return;
    case "receive":
      await runReceive(command.siteURL, command.code, command.acceptWithoutAsking);
      return;
  }
}

try {
  await runCommand(parseCommand(process.argv.slice(2), process.env));
} catch (error) {
  printStatus(messageForError(error));
  process.exitCode = 1;
}
