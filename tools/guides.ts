import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

const source = join(import.meta.dir, "../apps/docs/content/docs");

/** Copies every guide into `destination`, keeping the docs folder layout. */
export function copyGuides(destination: string) {
  cpSync(source, destination, { recursive: true });
}

/** Copies one guide. Its links to other guides point into the installed harmonia.js package. */
export function copyGuide(guide: string, destination: string) {
  // From node_modules/@harmonia.js/solid/docs/, harmonia.js is a sibling of the scope folder.
  const core = "../../../harmonia.js/docs";
  const text = readFileSync(join(source, guide), "utf8").replace(
    /(?<=\]\(<?|href=")\.[^"#\s]*?\.mdx/g,
    (href) => {
      const target = posix.join(posix.dirname(guide), href);
      return target === guide ? `./${posix.basename(guide)}` : `${core}/${target}`;
    },
  );
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, text);
}
