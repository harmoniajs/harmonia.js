import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { version } from "../package.json";

const temp = mkdtempSync(join(tmpdir(), "create-harmonia-"));
/** An empty npm, as this version of harmonia.js may not be published yet. */
const npm = Bun.serve({ port: 0, fetch: () => new Response("{}", { status: 404 }) });
afterAll(async () => {
  await npm.stop(true);
  rmSync(temp, { recursive: true });
});

// Runs the published files, as npm leaves some out.
await $`bun pm pack --quiet --destination ${temp}`.cwd(join(import.meta.dir, "..")).quiet();
await $`tar -xzf create-harmonia.js-${version}.tgz`.cwd(temp);

async function create(folder: string) {
  const env = { ...process.env, BUN_CONFIG_REGISTRY: npm.url.href, BUN_INSTALL_CACHE_DIR: temp };
  const { stdout, stderr, exitCode } = await $`bun package/index.ts ${folder}`
    .cwd(temp)
    .env(env)
    .nothrow()
    .quiet();
  return { output: `${stdout}${stderr}`, exitCode };
}

test("starts a bot", async () => {
  const { output, exitCode } = await create("dice bot");
  expect(output).toContain(`harmonia.js@^${version} failed to resolve`);
  // It couldn't install anything, so that's the first thing to do.
  expect(output).toContain('cd "dice bot"\n  bun install\n  bun run deploy');
  expect(exitCode).toBe(0);

  const bot = join(temp, "dice bot");
  expect(readdirSync(bot).sort()).toEqual([
    ".env",
    ".env.example",
    ".gitignore",
    "README.md",
    "package.json",
    "src",
    "tsconfig.json",
  ]);
  expect(await Bun.file(join(bot, "package.json")).json()).toMatchObject({
    name: "dice bot",
    dependencies: { "harmonia.js": `^${version}` },
  });
});

test("leaves a folder with files alone", async () => {
  const { output, exitCode } = await create("package");
  expect(output).toContain("already has files in it");
  expect(exitCode).toBe(1);
});
