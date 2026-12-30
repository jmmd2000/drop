import { chmod, copyFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import rootPackage from "../../package.json" with { type: "json" };
import cliPackage from "./package.json" with { type: "json" };

const outfile = "dist/drop.js";

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  outfile,
  banner: { js: "#!/usr/bin/env node" },
});
await chmod(outfile, 0o755);

// The dist folder is the npm package. It has no dependencies, because drop.js has everything in it.
const publishedPackage = {
  name: "@jamesmddoyle/drop",
  version: rootPackage.version,
  description: rootPackage.description,
  author: rootPackage.author,
  license: rootPackage.license,
  repository: { type: "git", url: "git+https://github.com/jmmd2000/drop.git", directory: "apps/cli" },
  type: "module",
  bin: { drop: "drop.js" },
  engines: cliPackage.engines,
};
await writeFile("dist/package.json", `${JSON.stringify(publishedPackage, null, 2)}\n`);
await copyFile("README.md", "dist/README.md");
await copyFile("../../LICENSE", "dist/LICENSE");
