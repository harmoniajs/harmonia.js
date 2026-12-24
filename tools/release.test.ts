import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import {
  distTag,
  latestEntry,
  linkChanges,
  newChanges,
  overrideArgs,
  peerRange,
} from "./release.ts";

describe("release helpers", () => {
  test("accepts one package override", () => {
    expect(overrideArgs("")).toEqual([]);
    expect(overrideArgs(" solid=0.1.0 ")).toEqual(["--override-version", "solid=0.1.0"]);
    expect(overrideArgs("harmonia=0.1.0-alpha.4")).toEqual([
      "--override-version",
      "harmonia=0.1.0-alpha.4",
    ]);
    for (const value of ["0.1.0", "core=0.1.0", "solid=0.1", "solid=0.1.0-alpha", "solid=1=2"])
      expect(() => overrideArgs(value)).toThrow("Expected harmonia=X.Y.Z");
  });

  test("publishes prereleases to their label's dist-tag", () => {
    expect(distTag("0.1.0")).toBe("latest");
    expect(distTag("0.1.0-alpha.1")).toBe("alpha");
    expect(distTag("1.0.0-rc.0")).toBe("rc");
  });

  test("keeps only changes earlier prereleases have not listed", () => {
    const earlier =
      "## 0.1.0-alpha.1 (2026-12-20)\n\n### Fixes\n\n- old ([`aaaaaaa`](https://x))\n";
    const entry =
      "\n\n### Features\n\n- old feature (`bbbbbbb`)\n\n### Fixes\n\n- old (`aaaaaaa`)\n- new (`ccccccc`)\n\n";
    expect(newChanges(entry, earlier + "- old feature ([`bbbbbbb`](https://x))\n")).toBe(
      "\n\n### Fixes\n\n- new (`ccccccc`)\n\n",
    );
    expect(newChanges(entry, "")).toBe(entry);
    expect(newChanges("\n\n### Fixes\n\n- old (`aaaaaaa`)\n", earlier)).toBe("");
  });

  test("keeps Solid compatible with later non-breaking core releases", () => {
    expect(peerRange("0.0.3")).toBe("~0.0.3");
    expect(Bun.semver.satisfies("0.0.9", peerRange("0.0.3"))).toBe(true);
    expect(Bun.semver.satisfies("0.1.0", peerRange("0.0.3"))).toBe(false);
    expect(Bun.semver.satisfies("0.2.5", peerRange("0.2.1"))).toBe(true);
    expect(Bun.semver.satisfies("0.3.0", peerRange("0.2.1"))).toBe(false);
    expect(peerRange("1.2.3")).toBe("^1.2.3");
  });

  test("finds only the newest changelog entry", () => {
    const text = "## 0.0.4 (2026-12-21)\n\n- new\n\n## 0.0.3 (2026-12-20)\n\n- old\n";
    const { start, end } = latestEntry(text, "0.0.4");
    expect(text.slice(start, end).trim()).toBe("- new");
    expect(() => latestEntry(text, "0.0.3")).toThrow("found 0.0.4");
  });

  test("links pull requests and commits at the end of change lines", () => {
    const linked = linkChanges("- fix (#6) (`abc1234`)\n- other (`def5678`)\n", (short) =>
      short.padEnd(40, "0"),
    );
    expect(linked).toMatch(
      /^- fix \(\[#6\]\(\S+\/pull\/6\)\) \(\[`abc1234`\]\(\S+\/commit\/abc12340{33}\)\)$/m,
    );
    expect(linked).toMatch(/^- other \(\[`def5678`\]\(\S+\/commit\/def56780{33}\)\)$/m);
  });
});

const script = join(import.meta.dir, "release.ts");
const root = mkdtempSync(join(tmpdir(), "harmonia-release-"));
const repo = join(root, "repo");
const bin = join(root, "bin");
const log = join(root, "commands.log");
const outputs = join(root, "github-output");
const runner = join(root, "runner");

const registry = new Map<string, string>();
const lookups: string[] = [];
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    lookups.push(path);
    const integrity = registry.get(path);
    return integrity ? Response.json({ dist: { integrity } }) : new Response("{}", { status: 404 });
  },
});

const env = {
  ...process.env,
  PATH: `${bin}:${process.env.PATH}`,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GITHUB_EVENT_NAME: "push",
  GITHUB_OUTPUT: outputs,
  GITHUB_REF: "refs/heads/main",
  GITHUB_REPOSITORY: "harmoniajs/harmonia.js",
  GITHUB_SERVER_URL: "https://github.com",
  GITHUB_SHA: "",
  RUNNER_TEMP: runner,
  npm_config_registry: server.url.href,
  FAKE_GH_VIEW: "1",
  FAKE_KNOPE: "",
  FAKE_LOG: log,
};

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function git(...args: string[]) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", env }).trim();
}

function json(value: Record<string, string | string[] | Record<string, string>>) {
  return JSON.stringify(value, null, 2) + "\n";
}

function core(version: string) {
  return json({ name: "harmonia.js", version, type: "module", files: ["index.js"] });
}

function create(version: string) {
  return json({ name: "create-harmonia.js", version, type: "module", files: ["index.ts"] });
}

function solid(version: string, peer: string) {
  return json({
    name: "@harmonia.js/solid",
    version,
    type: "module",
    files: ["index.js"],
    devDependencies: { "harmonia.js": "workspace:*" },
    peerDependencies: { "harmonia.js": peer },
  });
}

function changelog(version: string, changes: string, previous = "") {
  return `## ${version} (2026-12-21)\n\n### Fixes\n\n${changes}\n${previous && `\n${previous}`}`;
}

let knopeRuns = 0;

/** Make the fake Knope write and stage these files. Like Knope, it drops manifests' final newline. */
function knopeWrites(files: Record<string, string>) {
  const directory = join(root, `knope-${++knopeRuns}`);
  mkdirSync(directory);
  for (const [path, text] of Object.entries(files))
    write(join(directory, path), path.endsWith("package.json") ? text.trimEnd() : text);
  env.FAKE_KNOPE = directory;
}

function read(path: string) {
  return readFileSync(join(repo, path), "utf8");
}

function commands() {
  const text = readFileSync(log, "utf8");
  writeFileSync(log, "");
  return text.split("\n").filter(Boolean);
}

async function release(...args: string[]) {
  writeFileSync(outputs, "");
  const child = Bun.spawn([process.execPath, script, ...args], {
    cwd: repo,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, stdout, stderr, output: readFileSync(outputs, "utf8") };
}

/** Fail with the script output instead of a bare exit-code mismatch. */
function succeeded(result: { code: number; stderr: string }) {
  if (result.code !== 0) throw new Error(result.stderr);
}

async function sha512(path: string) {
  const bytes = await Bun.file(path).bytes();
  return `sha512-${new Bun.CryptoHasher("sha512").update(bytes).digest("base64")}`;
}

function resetTo(revision: string) {
  git("reset", "-q", "--hard", revision);
  git("clean", "-qfd");
}

beforeAll(() => {
  mkdirSync(runner, { recursive: true });
  write(log, "");
  write(
    join(bin, "knope"),
    '#!/bin/sh\necho "knope $*" >> "$FAKE_LOG"\n[ -z "$FAKE_KNOPE" ] || { cp -R "$FAKE_KNOPE/." . && git add -A packages; }\n',
  );
  write(join(bin, "npm"), '#!/bin/sh\necho "npm $*" >> "$FAKE_LOG"\n');
  write(
    join(bin, "gh"),
    '#!/bin/sh\necho "gh $*" >> "$FAKE_LOG"\n[ "$1 $2" != "release view" ] || exit "${FAKE_GH_VIEW:-1}"\n',
  );
  for (const command of ["knope", "npm", "gh"]) chmodSync(join(bin, command), 0o755);

  write(join(repo, "package.json"), json({ name: "fixture", workspaces: ["packages/*"] }));
  write(join(repo, "packages/harmonia/package.json"), core("0.0.2"));
  write(join(repo, "packages/harmonia/index.js"), "export const core = true;\n");
  write(join(repo, "packages/create/package.json"), create("0.0.2"));
  write(join(repo, "packages/create/index.ts"), "console.log(1);\n");
  write(join(repo, "packages/solid/package.json"), solid("0.0.1", "^0.0.2"));
  write(join(repo, "packages/solid/index.js"), "export const solid = true;\n");
  git("init", "-q", "-b", "main");
  execFileSync(process.execPath, ["install", "--lockfile-only", "--ignore-scripts"], {
    cwd: repo,
    env,
    stdio: "ignore",
  });
  git("add", "-A");
  git("commit", "-qm", "feat: establish the baseline");
});

afterAll(() => {
  server.stop(true);
  rmSync(root, { recursive: true, force: true });
});

describe("release lifecycle", () => {
  test("rejects an invalid override before running Knope", async () => {
    const result = await release("prepare", "core=0.1.0");
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Expected harmonia=X.Y.Z");
    expect(commands()).toEqual([]);
  });

  test("prepares linked notes, Solid's peer range and the lockfile", async () => {
    git("commit", "-q", "--allow-empty", "-m", "fix(http): keep headers (#6)");
    const short = git("rev-parse", "--short=7", "HEAD");
    knopeWrites({
      "packages/harmonia/package.json": core("0.0.3"),
      "packages/create/package.json": create("0.0.3"),
      "packages/harmonia/CHANGELOG.md": changelog("0.0.3", `- keep headers (#6) (\`${short}\`)`),
      "packages/solid/package.json": solid("0.0.2", "^0.0.2"),
      "packages/solid/CHANGELOG.md": changelog("0.0.2", "- baseline"),
    });

    const result = await release("prepare", "harmonia=0.0.3");
    succeeded(result);
    expect(commands()).toEqual(["knope prepare-release --override-version harmonia=0.0.3"]);
    expect(result.output).toBe("tags=harmonia/v0.0.3, solid/v0.0.2\n");

    const url = "https://github.com/harmoniajs/harmonia.js";
    const linked = `- keep headers ([#6](${url}/pull/6)) ([\`${short}\`](${url}/commit/${git("rev-parse", "HEAD")}))`;
    expect(read("packages/harmonia/CHANGELOG.md")).toContain(linked);
    expect(readFileSync(join(runner, "release-notes.md"), "utf8")).toBe(
      `<!-- knope-version: harmonia=0.0.3 -->\n## harmonia/v0.0.3\n\n### Fixes\n\n${linked}\n\n` +
        "## solid/v0.0.2\n\n### Fixes\n\n- baseline\n",
    );
    expect(JSON.parse(read("packages/solid/package.json")).peerDependencies).toEqual({
      "harmonia.js": "~0.0.3",
    });
    expect(read("packages/harmonia/package.json")).toBe(core("0.0.3"));
    expect(read("packages/create/package.json")).toBe(create("0.0.3"));
    expect(read("bun.lock")).toContain('"version": "0.0.3"');
    expect(git("diff", "--cached", "--name-only").split("\n")).toEqual([
      "bun.lock",
      "packages/create/package.json",
      "packages/harmonia/CHANGELOG.md",
      "packages/harmonia/package.json",
      "packages/solid/CHANGELOG.md",
      "packages/solid/package.json",
    ]);
    expect(git("status", "--porcelain", "--untracked-files=all")).not.toMatch(/^.[^ ]/m);
    git("commit", "-qm", "release: harmonia/v0.0.3, solid/v0.0.2");
  });

  test("publishes only from the pushed main commit", async () => {
    env.GITHUB_SHA = git("rev-parse", "HEAD^");
    const result = await release("publish");
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Publishing requires the pushed main commit");
    expect(commands()).toEqual([]);
  });

  const archives = new Map<string, string>();

  test("publishes packed archives to npm and GitHub", async () => {
    const sha = git("rev-parse", "HEAD");
    env.GITHUB_SHA = sha;
    const result = await release("publish");
    succeeded(result);
    expect(lookups.splice(0)).toEqual([
      "/harmonia.js/0.0.3",
      "/create-harmonia.js/0.0.3",
      "/%40harmonia.js%2Fsolid/0.0.2",
    ]);

    const lines = commands();
    const published = lines.filter((line) => line.startsWith("npm publish"));
    expect(published).toHaveLength(3);
    for (const line of published) {
      expect(line).toEndWith("--provenance --access public --tag latest --ignore-scripts");
      const file = line.split(" ")[2] ?? "";
      archives.set(basename(file), file);
    }
    expect([...archives.keys()]).toEqual([
      "harmonia.js-0.0.3.tgz",
      "create-harmonia.js-0.0.3.tgz",
      "harmonia.js-solid-0.0.2.tgz",
    ]);
    const solidArchive = archives.get("harmonia.js-solid-0.0.2.tgz") ?? "";
    const packed = JSON.parse(
      execFileSync("tar", ["-xzOf", solidArchive, "package/package.json"], { encoding: "utf8" }),
    );
    expect(packed.devDependencies).toEqual({ "harmonia.js": "0.0.3" });

    const created = lines.filter((line) => line.startsWith("gh release create"));
    expect(created).toEqual([
      `gh release create harmonia/v0.0.3 --target ${sha} --title harmonia/v0.0.3 --latest=true --notes-file ${runner}/release-notes.md ${archives.get("harmonia.js-0.0.3.tgz")} ${archives.get("create-harmonia.js-0.0.3.tgz")}`,
      `gh release create solid/v0.0.2 --target ${sha} --title solid/v0.0.2 --latest=false --notes-file ${runner}/release-notes.md ${solidArchive}`,
    ]);
  });

  test("retries skip finished work and refuse different npm bytes", async () => {
    git("tag", "harmonia/v0.0.3");
    registry.set("/harmonia.js/0.0.3", await sha512(archives.get("harmonia.js-0.0.3.tgz") ?? ""));
    env.FAKE_GH_VIEW = "0";
    const retry = await release("publish");
    succeeded(retry);
    // Harmonia is packed again with identical bytes, so only the other two still need publishing.
    expect(commands().map((line) => line.split(" --")[0]?.replace(/ \/\S*\//, " "))).toEqual([
      "npm publish create-harmonia.js-0.0.3.tgz",
      "gh release view harmonia/v0.0.3",
      "npm publish harmonia.js-solid-0.0.2.tgz",
      "gh release create solid/v0.0.2",
    ]);

    registry.set("/harmonia.js/0.0.3", "sha512-other");
    const conflict = await release("publish");
    expect(conflict.code).not.toBe(0);
    expect(conflict.stderr).toContain("npm already has a different harmonia.js@0.0.3");
    expect(commands()).toEqual([]);
    lookups.length = 0;
  });

  test("waits for an unpublished release before preparing another", async () => {
    git("commit", "-q", "--allow-empty", "-m", "fix(solid): render later");
    const result = await release("prepare");
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("solid/v0.0.2 was merged but never published");
    expect(commands()).toEqual([]);
    git("tag", "solid/v0.0.2", "HEAD^");
  });

  test("leaves the release PR alone when nothing changed", async () => {
    knopeWrites({});
    const result = await release("prepare");
    succeeded(result);
    expect(result.output).toBe("");
    expect(commands()).toEqual(["knope prepare-release"]);
  });

  test("releases core alone while Solid's peer range accepts it", async () => {
    const before = git("rev-parse", "HEAD");
    knopeWrites({
      "packages/harmonia/package.json": core("0.0.4"),
      "packages/create/package.json": create("0.0.4"),
      "packages/harmonia/CHANGELOG.md": changelog(
        "0.0.4",
        "- later",
        read("packages/harmonia/CHANGELOG.md"),
      ),
    });
    const result = await release("prepare");
    succeeded(result);
    expect(result.output).toBe("tags=harmonia/v0.0.4\n");
    expect(git("diff", "--cached", "--name-only")).not.toContain("packages/solid");
    git("commit", "-qm", "release: harmonia/v0.0.4");
    commands();
    env.GITHUB_SHA = git("rev-parse", "HEAD");
    succeeded(await release("publish"));
    expect(lookups.splice(0)).toEqual(["/harmonia.js/0.0.4", "/create-harmonia.js/0.0.4"]);
    expect(commands().map((line) => line.split(" --")[0]?.replace(/ \/\S*\//, " "))).toEqual([
      "npm publish harmonia.js-0.0.4.tgz",
      "npm publish create-harmonia.js-0.0.4.tgz",
      "gh release create harmonia/v0.0.4",
    ]);
    resetTo(before);
  });

  test("publishes new prerelease changes to their dist-tag", async () => {
    const before = git("rev-parse", "HEAD");
    const fix = git("rev-parse", "--short=7", "HEAD");
    const listed = /\[`([0-9a-f]{7})`\]/.exec(read("packages/harmonia/CHANGELOG.md"))?.[1];
    knopeWrites({
      "packages/harmonia/package.json": core("0.0.4-alpha.0"),
      "packages/create/package.json": create("0.0.4-alpha.0"),
      "packages/harmonia/CHANGELOG.md": changelog(
        "0.0.4-alpha.0",
        `- keep headers (#6) (\`${listed}\`)`,
        read("packages/harmonia/CHANGELOG.md"),
      ),
      "packages/solid/package.json": solid("0.0.3-alpha.0", "~0.0.3"),
      "packages/solid/CHANGELOG.md": changelog(
        "0.0.3-alpha.0",
        `- render later (\`${fix}\`)`,
        read("packages/solid/CHANGELOG.md"),
      ),
    });
    const result = await release("prepare");
    succeeded(result);
    // Core's entry only repeats a released change, so core stays out of this release.
    expect(result.output).toBe("tags=solid/v0.0.3-alpha.0\n");
    expect(
      git("status", "--porcelain", "--untracked-files=all", "packages/harmonia", "packages/create"),
    ).toBe("");
    git("commit", "-qm", "release: solid/v0.0.3-alpha.0");
    commands();

    env.GITHUB_SHA = git("rev-parse", "HEAD");
    succeeded(await release("publish"));
    expect(lookups.splice(0)).toEqual(["/%40harmonia.js%2Fsolid/0.0.3-alpha.0"]);
    const [published, created, ...rest] = commands();
    expect(published).toEndWith("--provenance --access public --tag alpha --ignore-scripts");
    expect(created).toStartWith("gh release create solid/v0.0.3-alpha.0 ");
    expect(created).toContain(" --prerelease ");
    expect(rest).toEqual([]);
    resetTo(before);
  });

  test("blocks a core release that Solid's peer range excludes", async () => {
    knopeWrites({
      "packages/harmonia/package.json": core("0.1.0"),
      "packages/create/package.json": create("0.1.0"),
      "packages/harmonia/CHANGELOG.md": changelog(
        "0.1.0",
        "- breaking",
        read("packages/harmonia/CHANGELOG.md"),
      ),
    });
    const result = await release("prepare");
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("peer range ~0.0.3 excludes 0.1.0");
    resetTo("HEAD");
    commands();
  });

  test("rejects release merges with unrelated changes", async () => {
    const before = git("rev-parse", "HEAD");
    const cases: [string, string, string][] = [
      [
        "packages/harmonia/index.js",
        "export const core = false;\n",
        "Unexpected: packages/harmonia/index.js",
      ],
      [
        "packages/harmonia/package.json",
        core("0.0.4").replace('"type"', '"private": "true",\n  "type"'),
        "may only change its version",
      ],
      [
        "packages/create/package.json",
        create("0.0.5"),
        "Invalid harmonia release: create-harmonia.js@0.0.3 -> create-harmonia.js@0.0.5",
      ],
      ["packages/create/package.json", create("0.0.3"), "Expected harmonia to update"],
    ];
    for (const [path, text, error] of cases) {
      write(join(repo, "packages/harmonia/package.json"), core("0.0.4"));
      write(join(repo, "packages/create/package.json"), create("0.0.4"));
      write(
        join(repo, "packages/harmonia/CHANGELOG.md"),
        changelog("0.0.4", "- later", read("packages/harmonia/CHANGELOG.md")),
      );
      write(join(repo, path), text);
      git("commit", "-qam", "release: harmonia/v0.0.4");
      env.GITHUB_SHA = git("rev-parse", "HEAD");
      const result = await release("publish");
      expect(result.code).not.toBe(0);
      expect(result.stderr).toContain(error);
      expect(commands()).toEqual([]);
      resetTo(before);
    }

    write(join(repo, "packages/harmonia/package.json"), core("0.0.1"));
    write(join(repo, "packages/create/package.json"), create("0.0.1"));
    write(
      join(repo, "packages/harmonia/CHANGELOG.md"),
      changelog("0.0.1", "- older", read("packages/harmonia/CHANGELOG.md")),
    );
    git("commit", "-qam", "release: harmonia/v0.0.1");
    env.GITHUB_SHA = git("rev-parse", "HEAD");
    const downgrade = await release("publish");
    expect(downgrade.stderr).toContain(
      "Invalid harmonia release: harmonia.js@0.0.3 -> harmonia.js@0.0.1",
    );
    expect(commands()).toEqual([]);
    expect(lookups).toEqual([]);
    resetTo(before);
  });
});
