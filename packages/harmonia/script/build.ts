import { $ } from "bun";
import packageJson from "../package.json";

await $`rm -rf dist`;

const entrypoints = [
  "src/index.ts",
  "src/deployment.ts",
  "src/stores/file.ts",
  "src/stores/memory.ts",
  "src/stores/memcached.ts",
  "src/stores/redis.ts",
];
for (const entrypoint of entrypoints) {
  const result = await Bun.build({
    entrypoints: [entrypoint],
    external: [
      ...Object.keys(packageJson.dependencies ?? {}),
      ...Object.keys(packageJson.peerDependencies ?? {}),
    ],
    format: "esm",
    outdir: "dist/esm",
    root: "src",
    sourcemap: "external",
    target: "node",
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exit(1);
  }
}

await $`bun --check dist/esm/index.js`;
await $`bun --check dist/esm/deployment.js`;
await $`bun --check dist/esm/stores/file.js`;
await $`bun --check dist/esm/stores/memory.js`;
await $`bun --check dist/esm/stores/memcached.js`;
await $`bun --check dist/esm/stores/redis.js`;
await $`tsc -p tsconfig.build.json --emitDeclarationOnly --declaration --declarationMap`;
