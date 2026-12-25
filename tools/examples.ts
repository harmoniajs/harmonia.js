// Typechecks the TypeScript examples in the guides and READMEs against the packages' source.
//
// Every example is a module inside a tiny app, tools/examples/, that provides whatever the guide
// doesn't show. An example can use a name without importing it if an earlier example on the page
// declares or imports it, or if libraries.ts or the page's own file in pages/ exports it.
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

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
  // The body of a `run`.
  if (/^return\b/m.test(code)) return ["command({ ...example, run: async () => {", "} });"];
  return ["", ""];
}

/** The names that an import or a declaration gives a module. */
function bindings(statement: ts.Statement) {
  let names: (ts.Node | undefined)[] = [];
  if (ts.isImportDeclaration(statement)) {
    const { name, namedBindings } = statement.importClause ?? {};
    names = [name];
    if (namedBindings && ts.isNamespaceImport(namedBindings)) names.push(namedBindings.name);
    else names.push(...(namedBindings?.elements.map((element) => element.name) ?? []));
  } else if (ts.isVariableStatement(statement))
    names = statement.declarationList.declarations.flatMap(({ name }) =>
      ts.isObjectBindingPattern(name) ? name.elements.map((element) => element.name) : [name],
    );
  else if (
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement)
  )
    names = [statement.name];
  return names.flatMap((name) => (name && ts.isIdentifier(name) ? [name.text] : []));
}

function isExported(statement: ts.Statement) {
  if (!ts.canHaveModifiers(statement)) return false;
  return !!ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
}

const statements = (file: string, text: string) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest).statements;

/** Each name that a file in the app exports, with the file. */
function exportsOf(file: string): [string, string][] {
  if (!existsSync(file)) return [];
  const names = statements(file, readFileSync(file, "utf8")).flatMap((statement) => {
    if (!ts.isExportDeclaration(statement)) return isExported(statement) ? bindings(statement) : [];
    const { exportClause } = statement;
    if (!exportClause) return [];
    if (ts.isNamespaceExport(exportClause)) return [exportClause.name.text];
    return exportClause.elements.map(({ name }) => name.text);
  });
  return names.map((name) => [name, file]);
}

/** Turns a page's fences into modules that import what they don't declare. */
function examplesIn(guide: string, markdown: string) {
  // pages/ follows the guides' paths, without route groups such as `(commands)`.
  const path = guide.replace(guides, "").replace(/\(.+?\)\//, "");
  const page = join(app, "pages", path.replace(/\.mdx?$/, ".ts"));
  const shared = exportsOf(libraries);
  const own = exportsOf(page);
  /** Names from the page's earlier examples, and the example to import each from. */
  const declared = new Map<string, string>();
  const imported = new Map<string, string>();

  return fences(markdown).map(({ line, extension, code }): [string, Example] => {
    const file = join(app, `${guide.replace(/\W+/g, "-")}-${line}.${extension}`);
    const [before, after] = surroundings(code);
    // Blank lines up to the fence keep the guide's line numbers.
    let text = `${"\n".repeat(line - 1)}${before}\n${code}\n${after}\n`;

    // Later entries win.
    const available = new Map([...declared, ...shared, ...imported, ...own]);
    const unexported: string[] = [];
    for (const statement of statements(file, text)) {
      for (const name of bindings(statement)) {
        available.delete(name);
        (ts.isImportDeclaration(statement) ? imported : declared).set(name, file);
        if (!isExported(statement)) unexported.push(name);
      }
    }
    // Imports are hoisted, so they can go at the end. Unused ones do no harm.
    for (const [name, from] of available) text += `import { ${name} } from "${from}";\n`;
    text += `export { ${unexported.join(", ")} };\n`;

    return [file, { text, guide, page }];
  });
}

/** Compiles the app together with the examples, which aren't on disk. */
function typecheck(examples: Map<string, Example>) {
  const config = ts.getParsedCommandLineOfConfigFile(join(app, "tsconfig.json"), undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
      throw new Error(ts.flattenDiagnosticMessageText(messageText, "\n"));
    },
  })!;
  const host = ts.createCompilerHost(config.options);
  const { fileExists, readFile } = host;
  host.fileExists = (file) => examples.has(file) || fileExists(file);
  host.readFile = (file) => examples.get(file)?.text ?? readFile(file);
  const files = [...config.fileNames, ...examples.keys()];
  return ts.getPreEmitDiagnostics(ts.createProgram(files, config.options, host));
}

function describe(diagnostic: ts.Diagnostic, examples: Map<string, Example>) {
  const { file, start = 0, code, messageText } = diagnostic;
  const message = ts.flattenDiagnosticMessageText(messageText, "\n  ");
  if (!file) return message;
  const { line, character } = file.getLineAndCharacterOfPosition(start);
  const example = examples.get(file.fileName);
  const name = example?.guide ?? relative(root, file.fileName);
  const error = `${name}:${line + 1}:${character + 1} ${message}`;
  if (!example || !missing.has(code)) return error;
  return `${error}\n  Import it in the example, or export it from ${relative(root, example.page)}.`;
}

/**
 * Typechecks the examples in `pages`, a map of paths from the repository root to their text.
 *
 * @returns How many examples there are, and a message for each problem.
 */
export function check(pages: Record<string, string>) {
  const examples = new Map(
    Object.entries(pages).flatMap(([guide, markdown]) => examplesIn(guide, markdown)),
  );
  const errors = typecheck(examples).map((diagnostic) => describe(diagnostic, examples));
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

  const { count, errors } = check(pages);
  if (errors.length) {
    console.error(errors.join("\n"));
    console.error(`\nProblems in ${count} docs examples: ${errors.length}`);
    process.exit(1);
  }
  console.log(`Typechecked ${count} docs examples`);
}
