import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const TOOL_PATH = path.resolve(import.meta.dirname, "../../cli/dist/drop.js");

/** The built command line tool, running in a folder of its own. */
export class CommandLine {
  readonly folder: string;
  output = "";
  errorOutput = "";
  private child: ChildProcess | null = null;

  private readonly siteURL: string;

  private constructor(folder: string, siteURL: string) {
    this.folder = folder;
    this.siteURL = siteURL;
  }

  static async create(siteURL: string): Promise<CommandLine> {
    return new CommandLine(await mkdtemp(path.join(tmpdir(), "drop-command-line-")), siteURL);
  }

  run(commandLine: string[], input = ""): void {
    this.output = "";
    this.errorOutput = "";
    this.child = spawn(process.execPath, [TOOL_PATH, ...commandLine], {
      cwd: this.folder,
      env: { ...process.env, DROP_SERVER: this.siteURL, XDG_CONFIG_HOME: path.join(this.folder, ".config") },
    });
    this.child.stdin?.end(input);
    this.child.stdout?.on("data", data => (this.output += data));
    this.child.stderr?.on("data", data => (this.errorOutput += data));
  }

  async waitForExit(): Promise<number | null> {
    if (!this.child) throw new Error("Nothing is running");
    if (this.child.exitCode === null) await once(this.child, "close");
    return this.child.exitCode;
  }

  /** Does what Ctrl-C does. */
  interrupt(): void {
    this.child?.kill("SIGINT");
  }

  /** Stops it where it is, like a phone that locks. Its connection stays open. */
  freeze(): void {
    this.child?.kill("SIGSTOP");
  }

  unfreeze(): void {
    this.child?.kill("SIGCONT");
  }

  /** Ends it with no chance to say so. */
  kill(): void {
    this.child?.kill("SIGKILL");
  }

  async remove(): Promise<void> {
    this.child?.kill();
    await rm(this.folder, { recursive: true, force: true });
  }
}
