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
  tsconfig: "./tsconfig.build.json",
});
if (!result.success) throw new AggregateError(result.logs, "Solid package build failed");
const index = result.outputs.find((output) => output.path.endsWith("/index.js"));
const imports = new Bun.Transpiler().scanImports(await index!.text());
if (!imports.some(({ path }) => path === "harmonia.js")) {
  throw new Error("dist/index.js must import harmonia.js instead of bundling it");
}
await $`tsc -p tsconfig.build.json`;
