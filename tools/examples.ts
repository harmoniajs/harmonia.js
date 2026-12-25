// Typechecks the TypeScript examples in the guides and READMEs against the packages' source.
//
// Every example is a module inside a tiny app, tools/examples/, that provides whatever the guide
// doesn't show. An example can use a name without importing it if an earlier example on the page
// declares or imports it, or if libraries.ts or the page's own file in pages/ exports it.
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  type Node,
  type Statement,
  SyntaxKind,
  canHaveModifiers,
  isClassDeclaration,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isNamespaceExport,
  isNamespaceImport,
  isObjectBindingPattern,
  isTypeAliasDeclaration,
  isVariableStatement,
} from "typescript/ast";
import { createFileSystemLayer } from "typescript/fs";
import { API, flattenDiagnosticMessage, type Diagnostic } from "typescript/async";

const root = join(import.meta.dir, "..");
const app = join(import.meta.dir, "examples");
const libraries = join(app, "libraries.ts");
const guides = "apps/docs/content/docs/";
/** "Cannot find name" and "Cannot find module". */
const missing = new Set([2304, 2307, 2552, 18004]);

/** An example, placed in the app. It only exists in memory. */
interface Example {
  text: string;
  /** The guide or README it's from. */
  guide: string;
  /** Where the page's own names go. */
  page: string;
}

function fences(markdown: string) {
  const pattern = /^[ \t]*```(ts|tsx|typescript)\b.*\n([\s\S]*?)\n[ \t]*```[ \t]*$/gm;
  return Array.from(markdown.matchAll(pattern), ({ 1: language, 2: code = "", index }) => ({
    /** The line of the opening backticks. */
    line: markdown.slice(0, index).split("\n").length,
    extension: language === "tsx" ? "tsx" : "ts",
    code,
  }));
}

/** What goes before and after a fragment to make it a whole module. */
function surroundings(code: string): [string, string] {
  // A lone property, such as `run`.
  if (/^(async )?(run|options)\b/.test(code)) return ["command({ ...example,", "});"];
  // Everything has one of these.
  if (/^(async )?onError\b/.test(code)) return ["defineModule({", "});"];
  // The body of a `run`.
  if (/^return\b/m.test(code)) return ["command({ ...example, run: async () => {", "} });"];
  return ["", ""];
}

/** The names that an import or a declaration gives a module. */
function bindings(statement: Statement) {
  let names: (Node | undefined)[] = [];
  if (isImportDeclaration(statement)) {
    const { name, namedBindings } = statement.importClause ?? {};
    names = [name];
    if (namedBindings && isNamespaceImport(namedBindings)) names.push(namedBindings.name);
    else names.push(...(namedBindings?.elements.map((element) => element.name) ?? []));
  } else if (isVariableStatement(statement))
    names = statement.declarationList.declarations.flatMap(({ name }) =>
      isObjectBindingPattern(name) ? name.elements.map((element) => element.name) : [name],
    );
  else if (
    isFunctionDeclaration(statement) ||
    isClassDeclaration(statement) ||
    isInterfaceDeclaration(statement) ||
    isTypeAliasDeclaration(statement)
  )
    names = [statement.name];
  return names.flatMap((name) => (name && isIdentifier(name) ? [name.text] : []));
}

function isExported(statement: Statement) {
  if (!canHaveModifiers(statement)) return false;
  return !!statement.modifiers?.some(({ kind }) => kind === SyntaxKind.ExportKeyword);
}

async function statements(typescript: API, file: string, text: string) {
  const { sourceFile } = await typescript.createSourceFile(file, text);
  return sourceFile.statements;
}

/** Each name that a file in the app exports, with the file. */
async function exportsOf(typescript: API, file: string): Promise<[string, string][]> {
  if (!existsSync(file)) return [];
  const source = await statements(typescript, file, readFileSync(file, "utf8"));
  const names = source.flatMap((statement) => {
    if (!isExportDeclaration(statement)) return isExported(statement) ? bindings(statement) : [];
    const { exportClause } = statement;
    if (!exportClause) return [];
    if (isNamespaceExport(exportClause)) return [exportClause.name.text];
    return exportClause.elements.map(({ name }) => name.text);
  });
  return names.map((name) => [name, file]);
}

/** Turns a page's fences into modules that import what they don't declare. */
async function examplesIn(typescript: API, guide: string, markdown: string) {
  // pages/ follows the guides' paths, without route groups such as `(commands)`.
  const path = guide.replace(guides, "").replace(/\(.+?\)\//, "");
  const page = join(app, "pages", path.replace(/\.mdx?$/, ".ts"));
  const shared = await exportsOf(typescript, libraries);
  const own = await exportsOf(typescript, page);
  /** Names from the page's earlier examples, and the example to import each from. */
  const declared = new Map<string, string>();
  const imported = new Map<string, string>();
  const examples: [string, Example][] = [];

  for (const { line, extension, code } of fences(markdown)) {
    const file = join(app, `${guide.replace(/\W+/g, "-")}-${line}.${extension}`);
    const [before, after] = surroundings(code);
    // Blank lines up to the fence keep the guide's line numbers.
    let text = `${"\n".repeat(line - 1)}${before}\n${code}\n${after}\n`;

    // Later entries win.
    const available = new Map([...declared, ...shared, ...imported, ...own]);
    const unexported: string[] = [];
    for (const statement of await statements(typescript, file, text)) {
      for (const name of bindings(statement)) {
        available.delete(name);
        (isImportDeclaration(statement) ? imported : declared).set(name, file);
        if (!isExported(statement)) unexported.push(name);
      }
    }
    // Imports are hoisted, so they can go at the end. Unused ones do no harm.
    for (const [name, from] of available) text += `import { ${name} } from "${from}";\n`;
    text += `export { ${unexported.join(", ")} };\n`;

    examples.push([file, { text, guide, page }]);
  }
  return examples;
}

/** Compiles the app together with the examples, which aren't on disk. */
async function typecheck(typescript: API, examples: Map<string, Example>) {
  const config = await typescript.parseConfigFile(join(app, "tsconfig.json"));
  const texts = Array.from(examples, ([file, { text }]) => [file, text] as const);
  await using snapshot = await typescript.createSnapshot({
    fileSystem: createFileSystemLayer(texts),
    createPrograms: [
      { rootFiles: [...config.fileNames, ...examples.keys()], compilerOptions: config.options },
    ],
  });
  const [program] = snapshot.operation.createdPrograms;
  const diagnostics = await Promise.all([
    program.getProgramDiagnostics(),
    program.getGlobalDiagnostics(),
    program.getSyntacticDiagnostics(),
    program.getSemanticDiagnostics(),
  ]);
  return [...config.errors, ...diagnostics.flat()];
}

function describe(diagnostic: Diagnostic, examples: Map<string, Example>) {
  const { fileName, startPosition, code } = diagnostic;
  const message = flattenDiagnosticMessage(diagnostic, "\n  ");
  if (!fileName || !startPosition) return message;
  const { line, character } = startPosition;
  const example = examples.get(fileName);
  const name = example?.guide ?? relative(root, fileName);
  const error = `${name}:${line + 1}:${character + 1} ${message}`;
  if (!example || !missing.has(code)) return error;
  return `${error}\n  Import it in the example, or export it from ${relative(root, example.page)}.`;
}

/**
 * Typechecks the examples in `pages`, a map of paths from the repository root to their text.
 *
 * @returns How many examples there are, and a message for each problem.
 */
export async function check(pages: Record<string, string>) {
  await using typescript = new API();
  const found = Object.entries(pages).map(([guide, markdown]) =>
    examplesIn(typescript, guide, markdown),
  );
  const examples = new Map((await Promise.all(found)).flat());
  const diagnostics = await typecheck(typescript, examples);
  const errors = diagnostics.map((diagnostic) => describe(diagnostic, examples));
  // By guide, then by line.
  errors.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return { count: examples.size, errors };
}

if (import.meta.main) {
  const paths = [
    "README.md",
    "apps/docs/src/app/(home)/example.mdx",
    ...new Bun.Glob("packages/*/README.md").scanSync({ cwd: root }),
    ...new Bun.Glob(`${guides}**/*.mdx`).scanSync({ cwd: root }),
  ].sort();
  const pages: Record<string, string> = {};
  for (const path of paths) pages[path] = await Bun.file(join(root, path)).text();

  const { count, errors } = await check(pages);
  if (errors.length) {
    console.error(errors.join("\n"));
    console.error(`\nProblems in ${count} docs examples: ${errors.length}`);
    process.exit(1);
  }
  console.log(`Typechecked ${count} docs examples`);
}
