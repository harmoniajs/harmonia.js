import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportEnums, inlineEnums } from "./enums.ts";

const core = join(import.meta.dir, "../packages/harmonia");
const everything = `export * from "discord-api-types/v10";`;
const root = mkdtempSync(join(tmpdir(), "harmonia-enums-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Bundles the code and returns the path of the result. */
async function bundle(code: string, plugin = inlineEnums(core)) {
  const entry = join(root, `${Bun.hash(code)}.ts`);
  await Bun.write(entry, code);
  const outdir = join(root, crypto.randomUUID());
  const { outputs } = await Bun.build({ entrypoints: [entry], outdir, plugins: [plugin] });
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

test.each([
  ["inlined", inlineEnums],
  ["exported", exportEnums],
])("every enum keeps its values when %s", async (_, plugin) => {
  const enums = await import(await bundle(everything, plugin(core)));
  const types = await import(Bun.resolveSync("discord-api-types/v10", core));

  const names = Object.keys(enums);
  expect(names).toContainValues(["ComponentType", "Locale", "PermissionFlagsBits"]);
  for (const name of names) expect(enums[name], name).toEqual(types[name]);
});

test("a bot only bundles the exported enums that it uses", async () => {
  const enums = await bundle(everything, exportEnums(core));
  const path = await bundle(`
    import { ChannelType } from ${JSON.stringify(enums)};
    export const isText = (type: number) => type === ChannelType.GuildText;
  `);
  const code = await Bun.file(path).text();

  expect(code).toContain("GuildText");
  expect(code).not.toContain("BanMembers");
  expect(code.length).toBeLessThan(2000);
});

test("harmonia.js/enums has every enum", async () => {
  const enums = await import("../packages/harmonia/src/enums.ts");
  const all = await import(await bundle(everything));

  expect(Object.keys(enums)).toEqual(Object.keys(all));
});

test("importing anything else fails the build", async () => {
  const code = `import { Routes } from "discord-api-types/v10"; console.log(Routes.user());`;

  await expect(bundle(code)).rejects.toThrow();
});
