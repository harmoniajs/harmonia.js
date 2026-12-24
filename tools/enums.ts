import type { BunPlugin } from "bun";

/**
 * Replaces the enums of `discord-api-types` with their values, as in `64` for
 * `MessageFlags.Ephemeral`. The package is CommonJS, which Vitest can't load in a Worker.
 *
 * @param from - A directory in the package that has the dependency.
 */
export const inlineEnums = (from: string): BunPlugin => ({
  name: "inline-enums",
  setup(build) {
    build.onResolve({ filter: /^discord-api-types\// }, ({ path }) => ({
      path,
      namespace: "enums",
    }));
    build.onLoad({ filter: /.*/, namespace: "enums" }, async ({ path }) => {
      const types: object = await import(Bun.resolveSync(path, from));
      return { contents: Object.entries(types).map(declare).join("\n"), loader: "ts" };
    });
  },
});

/** Writes an enum as TypeScript, which Bun can inline. Leaves out everything else. */
function declare([name, value]: [string, unknown]) {
  // Enums also map their numbers back to names. TypeScript adds those again.
  const members = Object.entries(Object(value)).filter(([key]) => !/^-?\d/.test(key));
  const kinds = new Set(members.map(([, member]) => typeof member));
  if (kinds.has("bigint")) {
    // The permissions. An enum can't have bigints.
    const bits = members.map(([key, bit]) => `${key}: ${bit}n`);
    return `export const ${name} = { ${bits.join(", ")} };`;
  }
  if (!kinds.size || !kinds.isSubsetOf(new Set(["number", "string"]))) return "";
  const constants = members.map(([key, constant]) => `${key} = ${JSON.stringify(constant)}`);
  return `export enum ${name} { ${constants.join(", ")} }`;
}
