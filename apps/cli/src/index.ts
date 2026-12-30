import { version } from "../../../package.json";
import { parseCommand, USAGE, type Command } from "./arguments";
import { messageForError } from "./errorMessages";
import { printResult, printStatus } from "./output";
import { runReceive, runRequest } from "./receiveCommand";
import { readSignIn, type SignIn } from "./savedSignIn";
import { runAnswerRequest, runSend } from "./sendCommand";
import { runLogin, runLogout } from "./signInCommands";

async function runCommand(command: Command, signIn: SignIn | null): Promise<void> {
  // The token is only for the site that gave it.
  const tokenFor = (siteURL: string): string | undefined => (signIn?.siteURL === siteURL ? signIn.token : undefined);

  switch (command.name) {
    case "help":
      printResult(USAGE);
      return;
    case "version":
      printResult(version);
      return;
    case "login":
      await runLogin(command.siteURL);
      return;
    case "logout":
      await runLogout(signIn, command.isEverywhere);
      return;
    case "send":
      await runSend(command.siteURL, command.filePaths, command.showsQRCode, tokenFor(command.siteURL));
      return;
    case "answerRequest":
      await runAnswerRequest(command.siteURL, command.filePaths, command.code);
      return;
    case "request":
      await runRequest(command.siteURL, command.showsQRCode, command.acceptWithoutAsking, tokenFor(command.siteURL));
      return;
    case "receive":
      await runReceive(command.siteURL, command.code, command.acceptWithoutAsking);
      return;
  }
}

try {
  const signIn = await readSignIn();
  const defaults = { environmentSite: process.env.DROP_SERVER, signedInSite: signIn?.siteURL };
  await runCommand(parseCommand(process.argv.slice(2), defaults), signIn);
} catch (error) {
  printStatus(messageForError(error));
  process.exitCode = 1;
}
