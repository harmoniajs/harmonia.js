import type { BunPlugin } from "bun";

type Member = [name: string, value: unknown];

/**
 * Replaces the enums of `discord-api-types` with their values, as in `64` for
 * `MessageFlags.Ephemeral`. The package is CommonJS, which Vitest can't load in a Worker.
 *
 * @param from - A directory in the package that has the dependency.
 */
export const inlineEnums = (from: string) => rewriteEnums(from, asEnum);

/**
 * Turns the enums of `discord-api-types` into plain objects, for a module that exports them.
 * Bundlers can remove the ones that a bot doesn't use.
 *
 * @param from - A directory in the package that has the dependency.
 */
export const exportEnums = (from: string) => rewriteEnums(from, asObject);

const rewriteEnums = (from: string, write: typeof asObject): BunPlugin => ({
  name: "discord-enums",
  setup(build) {
    build.onResolve({ filter: /^discord-api-types\// }, ({ path }) => ({
      path,
      namespace: "enums",
    }));
    build.onLoad({ filter: /.*/, namespace: "enums" }, async ({ path }) => {
      const types: object = await import(Bun.resolveSync(path, from));
      const enums = Object.entries(types).filter(([, value]) => isEnum(value));
      const code = enums.map(([name, value]) => `export ${write(name, Object.entries(value))}`);
      return { contents: code.join("\n"), loader: "ts" };
    });
  },
});

/** Enums map their numbers back to names, so those keys don't count. */
const isNamed = ([key]: Member) => !/^-?\d/.test(key);

function isEnum(value: unknown) {
  const members = Object.entries(Object(value)).filter(isNamed);
  const isConstant = ([, value]: Member) => ["number", "string", "bigint"].includes(typeof value);
  return members.length > 0 && members.every(isConstant);
}

function asObject(name: string, members: Member[]) {
  const fields = members.map(([key, value]) => `"${key}": ${literal(value)}`);
  return `const ${name} = { ${fields.join(", ")} };`;
}

function asEnum(name: string, members: Member[]) {
  // The permissions. TypeScript has no enums of bigints.
  if (members.some(([, value]) => typeof value === "bigint")) return asObject(name, members);
  const constants = members.filter(isNamed).map(([key, value]) => `${key} = ${literal(value)}`);
  return `enum ${name} { ${constants.join(", ")} }`;
}

const literal = (value: unknown) =>
  typeof value === "bigint" ? `${value}n` : JSON.stringify(value);
