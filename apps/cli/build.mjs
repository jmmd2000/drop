import { chmod } from "node:fs/promises";
import { build } from "esbuild";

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
