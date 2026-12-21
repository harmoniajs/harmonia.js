import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

const source = join(import.meta.dir, "../apps/docs/content/docs");
const site = new URL("https://docs.invalid/docs/");
const files = [...new Bun.Glob("**/*").scanSync({ cwd: source })].map((file) =>
  file.replaceAll("\\", "/"),
);

/** The page's site path, such as `deployment/` for `(commands)/deployment.mdx`. */
export function route(guide: string) {
  const segments = guide
    .replace(/\.mdx$/, "")
    .split("/")
    .filter((segment) => !/^\(.+\)$/.test(segment));
  if (segments.at(-1) === "index") segments.pop();
  return segments.map((segment) => `${segment}/`).join("");
}

// Keyed without the trailing slash, since links may omit it.
const guides = new Map(
  files
    .filter((file) => file.endsWith(".mdx"))
    .map((file) => [route(file).replace(/\/$/, ""), file]),
);

/**
 * The site resolves links like `../deployment` against the page URL, which drops route-group
 * folders such as `(commands)/`. Point them at the MDX files instead.
 */
function rewrite(guide: string, link: (target: string) => string) {
  const base = new URL(route(guide), site);
  return readFileSync(join(source, guide), "utf8").replace(
    /(\]\(|href=")((?:\.|\/docs\/)[^)"\s]*)/g,
    (_, prefix: string, href: string) => {
      const url = new URL(href, base);
      const target = guides.get(url.pathname.slice(site.pathname.length).replace(/\/$/, ""));
      if (!target) throw new Error(`${guide} links to a missing guide: ${href}`);
      return prefix + link(target) + url.hash;
    },
  );
}

function relative(from: string, to: string) {
  const path = posix.relative(posix.dirname(from), to);
  return path.startsWith(".") ? path : `./${path}`;
}

/** Copy every guide into `destination`, keeping the docs folder layout. */
export function copyGuides(destination: string) {
  for (const file of files) {
    const path = join(destination, file);
    mkdirSync(dirname(path), { recursive: true });
    if (file.endsWith(".mdx"))
      writeFileSync(
        path,
        rewrite(file, (target) => relative(file, target)),
      );
    else cpSync(join(source, file), path);
  }
}

/** Copy one guide. Links to other guides point into the installed harmonia.js package. */
export function copyGuide(guide: string, destination: string) {
  mkdirSync(dirname(destination), { recursive: true });
  // From node_modules/@harmonia.js/solid/docs/, harmonia.js is a sibling of the scope folder.
  const core = "../../../harmonia.js/docs";
  const name = posix.basename(destination);
  writeFileSync(
    destination,
    rewrite(guide, (target) => (target === guide ? `./${name}` : `${core}/${target}`)),
  );
}
