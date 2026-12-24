import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Asks for a password without showing what is typed. It also reads one from another program, such as a password manager. */
export function readPassword(): Promise<string> {
  const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: hidden, terminal: process.stdin.isTTY });
  // The reader takes Ctrl-C for itself in a terminal.
  reader.once("SIGINT", () => reader.close());
  process.stderr.write("Password: ");
  return new Promise((resolve, reject) => {
    reader.once("line", line => {
      resolve(line);
      reader.close();
    });
    // Closing also comes after a line, when the promise is already settled.
    reader.once("close", () => {
      process.stderr.write("\n");
      reject(new Error("No password was given."));
    });
  });
}
