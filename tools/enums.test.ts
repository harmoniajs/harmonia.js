import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inlineEnums } from "./enums.ts";

const core = join(import.meta.dir, "../packages/harmonia");
const root = mkdtempSync(join(tmpdir(), "harmonia-enums-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Bundles the code and returns the path of the result. */
async function bundle(code: string) {
  const entry = join(root, "entry.ts");
  await Bun.write(entry, code);
  const { outputs } = await Bun.build({
    entrypoints: [entry],
    outdir: join(root, "dist"),
    plugins: [inlineEnums(core)],
  });
  return outputs[0]!.path;
}

test("a constant takes the place of an enum", async () => {
  const path = await bundle(`
    import { MessageFlags } from "discord-api-types/v10";
    export const isPrivate = (flags: number) => (flags & MessageFlags.Ephemeral) !== 0;
  `);
  const code = await Bun.file(path).text();

  expect(code).toContain("(flags & 64 /* Ephemeral */) !== 0");
  expect(code).not.toContain("import");
  expect(code).not.toContain("MessageFlags");
});

test("every enum keeps its values", async () => {
  const inlined = await import(await bundle(`export * from "discord-api-types/v10";`));
  const types = await import(Bun.resolveSync("discord-api-types/v10", core));

  const names = Object.keys(inlined);
  expect(names).toContainValues(["ComponentType", "Locale", "PermissionFlagsBits"]);
  for (const name of names) expect(inlined[name], name).toEqual(types[name]);
});

test("importing anything else fails the build", async () => {
  const code = `import { Routes } from "discord-api-types/v10"; console.log(Routes.user());`;

  await expect(bundle(code)).rejects.toThrow();
});
