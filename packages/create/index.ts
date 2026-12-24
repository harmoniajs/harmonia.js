#!/usr/bin/env bun
import { cp, readdir, rename } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { $ } from "bun";
import { version } from "./package.json";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const [name = "my-bot"] = process.argv.slice(2);
if (name.startsWith("-")) stop("Usage: bun create harmonia.js [folder]");

const folder = resolve(name);
const existing = await readdir(folder).catch(() => []);
if (existing.length) stop(`${folder} already has files in it. Pick another folder.`);

await cp(join(import.meta.dir, "template"), folder, { recursive: true });
// npm leaves .gitignore files out of packages.
await rename(join(folder, "gitignore"), join(folder, ".gitignore"));
await cp(join(folder, ".env.example"), join(folder, ".env"));

const file = join(folder, "package.json");
const manifest = await Bun.file(file).json();
manifest.name = basename(folder);
// The two packages are released together, so this is the version that the template is written for.
manifest.dependencies["harmonia.js"] = `^${version}`;
await Bun.write(file, `${JSON.stringify(manifest, null, 2)}\n`);

const { exitCode } = await $`bun install`.cwd(folder).nothrow();

const steps = [
  folder !== process.cwd() && `cd ${$.escape(name)}`,
  exitCode !== 0 && "bun install",
  "bun run deploy    # publishes /roll to your server",
  "bun start",
];
console.log(`
Your bot is ready. Fill in its .env, then run:

  ${steps.filter(Boolean).join("\n  ")}
`);
