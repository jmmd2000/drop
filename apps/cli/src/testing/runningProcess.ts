import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

interface ProcessOptions {
  folder?: string;
  environment?: Record<string, string>;
  /** What the program can read from its standard input. */
  input?: string;
}

/** A program from this repo, running on its own, with everything it has printed so far. */
export class RunningProcess {
  output = "";
  errorOutput = "";
  private readonly child: ChildProcess;

  /** Runs a TypeScript file, given by its path from the root of the repo. */
  constructor(entryPoint: string, commandLine: string[], options: ProcessOptions = {}) {
    const loader = import.meta.resolve("tsx");
    this.child = spawn(process.execPath, ["--import", loader, path.join(REPO_ROOT, entryPoint), ...commandLine], {
      cwd: options.folder,
      env: { ...process.env, ...options.environment },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child.stdin?.end(options.input);
    this.child.stdout?.on("data", data => (this.output += data));
    this.child.stderr?.on("data", data => (this.errorOutput += data));
  }

  /** Waits for a pattern in the output, and gives its first group. */
  async waitForOutput(pattern: RegExp): Promise<string> {
    while (true) {
      const found = this.output.match(pattern)?.[1];
      if (found !== undefined) return found;
      if (this.child.exitCode !== null) throw new Error(`The program ended first. It said: ${this.errorOutput}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }

  async waitForExit(): Promise<number | null> {
    if (this.child.exitCode === null) await once(this.child, "close");
    return this.child.exitCode;
  }

  /** Does what Ctrl-C does. */
  interrupt(): void {
    this.child.kill("SIGINT");
  }

  async stop(): Promise<void> {
    this.child.kill();
    await this.waitForExit();
  }
}
