import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Packs the command line tool, installs it in an empty folder and runs it.
 * Exits with code 1 when the package holds the wrong files, or when the installed command doesn't work.
 * Run `pnpm build` first.
 *
 * Usage: node scripts/checkPackage.js
 */

const PACKAGE_FOLDER = path.resolve(import.meta.dirname, "../apps/cli/dist");
const EXPECTED_FILES = ["LICENSE", "README.md", "drop.js", "package.json"];

const { version } = JSON.parse(readFileSync("package.json", "utf-8"));
const tempFolder = mkdtempSync(path.join(tmpdir(), "drop-package-"));

/** Runs a command through the shell, because npm and the installed command are scripts on Windows. */
function run(command, folder) {
  return execSync(command, { cwd: folder, encoding: "utf-8", stdio: ["ignore", "pipe", "inherit"] });
}

try {
  const [packed] = JSON.parse(run(`npm pack --json --pack-destination "${tempFolder}"`, PACKAGE_FOLDER));
  const files = packed.files.map(file => file.path).sort();
  if (files.join() !== EXPECTED_FILES.join()) {
    throw new Error(`the package holds ${files.join(", ")}, not ${EXPECTED_FILES.join(", ")}`);
  }

  writeFileSync(path.join(tempFolder, "package.json"), JSON.stringify({ private: true }));
  run(`npm install --no-audit --no-fund "./${packed.filename}"`, tempFolder);

  const printedVersion = run("npm exec --no -- drop --version", tempFolder).trim();
  if (printedVersion !== version) {
    throw new Error(`drop --version printed "${printedVersion}", not ${version}`);
  }
  process.stdout.write(`The packed command installs and runs as version ${version}.\n`);
} catch (error) {
  console.error(`Package check failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(tempFolder, { recursive: true, force: true });
}
