import { $ } from "bun";
import { copyGuide } from "../../../tools/guides.ts";

await $`rm -rf dist docs`;
copyGuide("ui/solid.mdx", "docs/solid.mdx");
const result = await Bun.build({
  entrypoints: ["src/index.ts", "src/jsx-runtime.ts"],
  outdir: "dist",
  root: "src",
  target: "node",
  format: "esm",
  packages: "external",
});
if (!result.success) throw new AggregateError(result.logs, "Solid package build failed");
await $`tsc -p tsconfig.build.json`;
