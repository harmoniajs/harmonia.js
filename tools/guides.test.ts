import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { copyGuide, copyGuides, route } from "./guides.ts";

const root = mkdtempSync(join(tmpdir(), "harmonia-guides-"));
const core = join(root, "core");
beforeAll(() => copyGuides(core));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Relative link targets, including route groups such as `(commands)` in the path. */
function links(text: string) {
  const starts = text.match(/(?:\]\(|href=")\./g)?.length ?? 0;
  const targets = Array.from(
    text.matchAll(/(?:\]\(|href=")(\.[^"#\s]*?\.mdx)(?=[#)"])/g),
    ([, target = ""]) => target,
  );
  expect(targets).toHaveLength(starts);
  return targets;
}

test("maps guides to their site paths", () => {
  expect(route("index.mdx")).toBe("");
  expect(route("(commands)/deployment.mdx")).toBe("deployment/");
  expect(route("stores/index.mdx")).toBe("stores/");
  expect(route("stores/redis.mdx")).toBe("stores/redis/");
});

test("points every link between guides at an MDX file", () => {
  let count = 0;
  for (const guide of new Bun.Glob("**/*.mdx").scanSync({ cwd: core })) {
    for (const target of links(readFileSync(join(core, guide), "utf8"))) {
      count++;
      expect(existsSync(join(core, dirname(guide), target))).toBe(true);
    }
  }
  expect(count).toBeGreaterThan(0);
  expect(readFileSync(join(core, "index.mdx"), "utf8")).toContain(
    'href="./(commands)/commands.mdx"',
  );
});

test("points the Solid guide's core links into the harmonia.js package", () => {
  const file = join(root, "solid/docs/solid.mdx");
  copyGuide("ui/solid.mdx", file);
  const prefix = "../../../harmonia.js/docs/";
  const targets = links(readFileSync(file, "utf8"));
  expect(targets.length).toBeGreaterThan(0);
  for (const target of targets) {
    expect(target).toStartWith(prefix);
    expect(existsSync(join(core, target.slice(prefix.length)))).toBe(true);
  }
});
