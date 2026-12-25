// Turns the client in @discordjs/core into what `api` is made of: its types, and a table of requests
// that's a tenth of its size. Run `bun run generate` after updating the package.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseSync,
  type Class,
  type Expression,
  type MethodDefinition,
  type ObjectExpression,
  type ParamPattern,
  type Program,
} from "oxc-parser";

const harmonia = join(import.meta.dir, "../packages/harmonia");
const core = join(harmonia, "node_modules/@discordjs/core");
const { Routes }: { Routes: Record<string, (...parts: string[]) => string> } = await import(
  Bun.resolveSync("discord-api-types/v10", harmonia)
);

export const destination = join(harmonia, "src/internal/discord-api.ts");

/** Harmonia replies to interactions by itself. */
const skipped = new Set(["interactions"]);

interface Source {
  program: Program;
  /** The code of a node. */
  text(node: { start: number; end: number }): string;
  /** The comment above a node. */
  docs(node: { start: number }): string;
}

/** One of the client's properties, such as `guilds`. */
interface Group {
  name: string;
  /** The class in the package. */
  className: string;
}

function parse(file: string): Source {
  const path = join(core, "dist", file);
  const source = readFileSync(path, "utf8");
  const { program, comments, errors } = parseSync(path, source);
  if (errors.length) throw new Error(errors[0]!.message);
  return {
    program,
    text: ({ start, end }) => source.slice(start, end),
    docs({ start }) {
      const comment = comments.findLast(({ end }) => end <= start);
      if (!comment || source.slice(comment.end, start).trim()) return "";
      return source.slice(comment.start, comment.end);
    },
  };
}

/** Finds the classes by name, whether they're declarations or variables. */
function classesOf({ program }: Source) {
  const classes = new Map<string, Class>();
  for (const statement of program.body) {
    if (statement.type === "ClassDeclaration") classes.set(statement.id!.name, statement);
    if (statement.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declarations)
      if (init?.type === "ClassExpression" && id.type === "Identifier") classes.set(id.name, init);
  }
  return classes;
}

const methodsOf = ({ body }: Class) =>
  body.body.filter(
    (member): member is MethodDefinition =>
      member.type === "MethodDefinition" && member.kind === "method",
  );

const nameOf = ({ key }: MethodDefinition) => {
  if (key.type !== "Identifier") throw new Error(`Unexpected method name: ${key.type}`);
  return key.name;
};

/** Reads the client's properties from its constructor, as in `this.guilds = new GuildsAPI(rest)`. */
function groupsOf(source: Source, client: Class): Group[] {
  const constructor = client.body.body.find(
    (member) => member.type === "MethodDefinition" && member.kind === "constructor",
  );
  const code = constructor ? source.text(constructor) : "";
  return Array.from(
    code.matchAll(/this\.(\w+) = new (\w+)\(/g),
    ([, name = "", className = ""]) => ({
      name,
      className,
    }),
  ).filter(({ name }) => !skipped.has(name));
}

/** Without its default. */
const bare = (param: ParamPattern) => (param.type === "AssignmentPattern" ? param.left : param);

/** Whether a parameter is `{ reason, signal }`, or a part of that. */
function isOptions(param: ParamPattern | undefined, { text }: Source) {
  const pattern = param && bare(param);
  if (pattern?.type !== "ObjectPattern") return false;
  return pattern.properties.every((property) => /^(reason|signal)$/.test(text(property)));
}

/**
 * Converts a method to a row of the table, such as `PUT /guilds/:/members/:/roles/:`.
 *
 * @returns The row, or `undefined` if the method does more than fill in a request.
 */
function rowOf(method: MethodDefinition, source: Source): string | undefined {
  const { text } = source;
  const [statement, ...others] = method.value.body?.body ?? [];
  if (others.length) return undefined;
  let call: Expression | null | undefined;
  if (statement?.type === "ReturnStatement") call = statement.argument;
  if (statement?.type === "ExpressionStatement") call = statement.expression;
  if (call?.type === "AwaitExpression") call = call.argument;
  if (call?.type !== "CallExpression") return undefined;
  const [, verb] = /^this\.rest\.(\w+)$/.exec(text(call.callee)) ?? [];
  const [route, sent] = call.arguments;
  if (!verb || route?.type !== "CallExpression") return undefined;
  const [, routeName = ""] = /^Routes\d*\.(\w+)$/.exec(text(route.callee)) ?? [];
  const createPath = Routes[routeName];
  if (!createPath) return undefined;

  const params = [...(method.value.params as ParamPattern[])];
  if (isOptions(params.at(-1), source)) params.pop();

  // Everything in the path comes first, in the same order.
  const parts: string[] = [];
  for (const part of route.arguments) {
    if (part.type === "Literal") {
      parts.push(String(part.value));
      continue;
    }
    const name = text(part).replace(/^encodeURIComponent\((\w+)\)$/, "$1");
    const param = params.shift();
    if (!param || text(bare(param)) !== name) return undefined;
    parts.push(placeholder(parts.length));
  }

  const fields = fieldsOf(sent as ObjectExpression | undefined, source);
  if (!fields) return undefined;
  const { auth, body, files, query, ...rest } = fields;
  if (Object.keys(rest).some((name) => name !== "reason" && name !== "signal")) return undefined;
  let inputs = "";
  if (auth) {
    if (auth !== "false") return undefined;
    inputs += "!";
  }
  for (const param of params) {
    const name = text(bare(param));
    if (query && new RegExp(`^makeURLSearchParams\\d*\\(${name}\\)$`).test(query)) inputs += "?";
    else if (body === name && !files) inputs += param.type === "AssignmentPattern" ? "~" : "=";
    else if (files === "files" && body && name === `{ files, ...${body} }`) inputs += "+";
    else return undefined;
  }
  if (Number(!!body) + Number(!!query) !== params.length) return undefined;

  const pattern = decodeURIComponent(createPath(...parts)).replace(/9{15}\d{2}/g, ":");
  return [verb.toUpperCase(), pattern, inputs].join(" ").trim();
}

/** Stands in for an ID, to find out where it goes in a path. */
const placeholder = (index: number) => "9".repeat(15) + String(index).padStart(2, "0");

/** The code of every field of an object, or `undefined` if there's more than fields. */
function fieldsOf(object: ObjectExpression | undefined, { text }: Source) {
  const fields: Record<string, string> = {};
  for (const property of object?.properties ?? []) {
    if (property.type !== "Property" || property.key.type !== "Identifier") return undefined;
    fields[property.key.name] = text(property.value);
  }
  return fields;
}

/** Writes a method's type, with a name instead of a pattern for each parameter. */
function signatureOf(method: MethodDefinition, source: Source) {
  const docs = source.docs(method);
  const names = Array.from(docs.matchAll(/@param (\w+)/g), ([, name]) => name);
  const params = (method.value.params as ParamPattern[]).map((param, index) => {
    if (param.type === "Identifier") return source.text(param);
    const type = "typeAnnotation" in param && param.typeAnnotation;
    const name = isOptions(param, source) ? "options" : names[index];
    if (!type || !name) throw new Error(`${nameOf(method)}() has a parameter without a name`);
    const optional = "optional" in param && param.optional ? "?" : "";
    return `${name}${optional}${source.text(type)}`;
  });
  const { returnType } = method.value;
  if (!returnType) throw new Error(`${nameOf(method)}() has no return type`);
  return `${docs}\n${nameOf(method)}(${params.join(", ")})${source.text(returnType)};`;
}

/** Uses Harmonia's types instead of the ones from @discordjs/rest, and imports from one place. */
const ownTypes = (code: string) =>
  code
    .replace(/\bdiscord_api_types_(v10|globals)\./g, "")
    .replace(/\bRequestData\b/g, "RestOptions")
    .replace(/\bRawFile\b/g, "RestFile")
    .replace(/\b(\w+)API\b(?=\.|\s*\{)/g, "$1Api");

/** Creates the whole file, before it's formatted. */
export function generate() {
  const types = parse("http-only.d.mts");
  const code = parse("http-only.mjs");
  const declared = classesOf(types);
  const defined = classesOf(code);
  const groups = groupsOf(code, defined.get("API")!);

  const interfaces: string[] = [];
  const table: Record<string, Record<string, string>> = {};
  const irregular: string[] = [];
  for (const { name, className } of groups) {
    const type = className.replace("API", "Api");
    const signatures = methodsOf(declared.get(className)!).filter(
      (method) => !types.docs(method).includes("@deprecated"),
    );
    interfaces.push(
      `interface ${type} {\n${signatures.map((method) => signatureOf(method, types)).join("\n")}\n}`,
    );

    const supported = new Set(signatures.map(nameOf));
    const odd: string[] = [];
    const rows: Record<string, string> = {};
    for (const method of methodsOf(defined.get(className)!)) {
      const methodName = nameOf(method);
      if (!supported.has(methodName)) continue;
      const row = rowOf(method, code);
      if (row) rows[methodName] = row;
      else odd.push(JSON.stringify(methodName));
    }
    table[name] = rows;
    if (odd.length) irregular.push(`${name}: Pick<${type}, ${odd.join(" | ")}>;`);
  }

  const { version } = JSON.parse(readFileSync(join(core, "package.json"), "utf8"));
  const body = ownTypes(
    [
      ...helpersOf(types, interfaces.join("\n")),
      ...interfaces,
      `/** Every request that Discord's API has, except for replies to interactions. */
      export interface DiscordApi {\n${groups
        .map(({ name, className }) => `readonly ${name}: ${className.replace("API", "Api")};`)
        .join("\n")}\n}`,
      `/** The methods that only fill in a request. \`createApi()\` explains how to read them. */
      export const requests: Readonly<Record<keyof DiscordApi, Readonly<Record<string, string>>>> =
        ${JSON.stringify(table)};`,
      `/** The methods that do more than that. */
      export interface IrregularMethods {\n${irregular.join("\n")}\n}`,
    ].join("\n\n"),
  );
  return `// Generated from @discordjs/core ${version} by tools/discord-api.ts, so don't edit it. The types and
// their docs are from there, under the Apache License 2.0: licenses/discordjs-core.txt
import type {\n${importsOf(types, body).join(",\n")},\n} from "discord-api-types/v10";
import type { RestFile, RestOptions } from "../rest.js";

${body}
`;
}

/** The package's own types that the methods use. */
function helpersOf({ program, text }: Source, code: string) {
  return program.body.flatMap((statement) => {
    if (statement.type !== "TSInterfaceDeclaration" && statement.type !== "TSTypeAliasDeclaration")
      return [];
    return uses(code, statement.id.name) ? [text(statement)] : [];
  });
}

/** The types from discord-api-types that the code uses. */
function importsOf({ program, text }: Source, code: string) {
  const names = new Set<string>();
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    if (statement.source.value !== "discord-api-types/v10") continue;
    for (const specifier of statement.specifiers)
      if (specifier.type === "ImportSpecifier") names.add(specifier.local.name);
  }
  for (const [, name = ""] of text(program).matchAll(/\bdiscord_api_types_\w+\.(\w+)/g))
    names.add(name);
  return [...names].filter((name) => uses(code, name)).toSorted();
}

const uses = (code: string, name: string) => new RegExp(`\\b${name}\\b`).test(code);

if (import.meta.main) {
  await Bun.write(destination, generate());
  await Bun.$`bunx oxfmt ${destination}`;
}
