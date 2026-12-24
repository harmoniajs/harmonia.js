import { $ } from "bun";
import { inlineEnums } from "../../../tools/enums.ts";
import { copyGuide } from "../../../tools/guides.ts";

await $`rm -rf dist docs`;
for (const guide of ["solid", "jsx", "durable"]) copyGuide(`ui/${guide}.mdx`, `docs/${guide}.mdx`);
const result = await Bun.build({
  entrypoints: ["index", "jsx-runtime", "runtime", "bun", "vite", "preload", "register"].map(
    (name) => `src/${name}.ts`,
  ),
  outdir: "dist",
  root: "src",
  target: "node",
  format: "esm",
  packages: "external",
  plugins: [
    inlineEnums(import.meta.dir),
    {
      // tsconfig paths point harmonia.js at core's source, which `packages` doesn't cover.
      name: "external-harmonia",
      setup(build) {
        build.onResolve({ filter: /^harmonia\.js(\/(ui|integrations))?$/ }, ({ path }) => ({
          path,
          external: true,
        }));
      },
    },
  ],
});
if (!result.success) throw new AggregateError(result.logs, "Solid package build failed");
const index = result.outputs.find((output) => output.path.endsWith("/index.js"));
if (!index) throw new Error("Missing dist/index.js");
const imports = new Bun.Transpiler().scanImports(await index.text());
for (const name of ["harmonia.js/integrations", "harmonia.js/ui"]) {
  if (!imports.some(({ path }) => path === name))
    throw new Error(`Missing external import: ${name}`);
}
await $`tsc -p tsconfig.build.json`;
