import { $ } from "bun";
import { exportEnums, inlineEnums } from "../../../tools/enums.ts";
import { copyGuides } from "../../../tools/guides.ts";
import packageJson from "../package.json";

await $`rm -rf dist docs`;
copyGuides("docs");

const entrypoints = [
  "src/index.ts",
  "src/http.ts",
  "src/enums.ts",
  "src/ui.ts",
  "src/integrations.ts",
  "src/stores/testing.ts",
  "src/deployment.ts",
  "src/stores/file.ts",
  "src/stores/memory.ts",
  "src/stores/memcached.ts",
  "src/stores/redis.ts",
];
const workerEntrypoints = new Set([
  "src/http.ts",
  "src/enums.ts",
  "src/ui.ts",
  "src/integrations.ts",
  "src/stores/testing.ts",
  "src/deployment.ts",
]);
for (const entrypoint of entrypoints) {
  const enums = entrypoint === "src/enums.ts" ? exportEnums : inlineEnums;
  const result = await Bun.build({
    entrypoints: [entrypoint],
    external: [
      ...Object.keys(packageJson.dependencies ?? {}),
      ...Object.keys(packageJson.peerDependencies ?? {}),
    ],
    define: { "process.env.HARMONIA_VERSION": JSON.stringify(packageJson.version) },
    format: "esm",
    outdir: "dist/esm",
    plugins: [enums(import.meta.dir)],
    root: "src",
    sourcemap: "external",
    target: workerEntrypoints.has(entrypoint) ? "browser" : "node",
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exit(1);
  }
  await $`bun --check ${result.outputs[0]!.path}`;
  if (workerEntrypoints.has(entrypoint)) {
    const imports = new Bun.Transpiler().scanImports(await result.outputs[0]!.text());
    const discordJs = imports.filter(({ path }) => path.split("/")[0] === "discord.js");
    if (discordJs.length > 0) {
      console.error(`${entrypoint} must not import discord.js`);
      process.exit(1);
    }
  }
}
await $`tsc -p tsconfig.build.json --emitDeclarationOnly --declaration --declarationMap`;
