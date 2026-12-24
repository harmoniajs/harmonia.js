import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workspaces = ["harmonia", "solid"] as const;
type Workspace = (typeof workspaces)[number];
/** The npm packages that are released together, at the same version. */
const folders: Record<Workspace, string[]> = { harmonia: ["harmonia", "create"], solid: ["solid"] };

interface Manifest {
  name: string;
  version: string;
  peerDependencies?: Record<string, string>;
}

interface Release {
  workspace: Workspace;
  packages: { folder: string; name: string }[];
  version: string;
  tag: string;
  previous: string | undefined;
  body: string;
}

// Knope's prerelease_label becomes the npm dist-tag, e.g. 0.1.0-alpha.1 publishes to `alpha`.
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-z]+)\.(0|[1-9]\d*))?$/;
const heading = /^## (\S+) \(\d{4}-\d\d-\d\d\)$/gm;
const core = "packages/harmonia/package.json";
const solid = "packages/solid/package.json";
const temp = process.env.RUNNER_TEMP ?? tmpdir();
const notes = join(temp, "release-notes.md");
const repository = `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${process.env.GITHUB_REPOSITORY ?? "harmoniajs/harmonia.js"}`;
const registry = (
  process.env.npm_config_registry ??
  process.env.NPM_CONFIG_REGISTRY ??
  "https://registry.npmjs.org"
).replace(/\/+$/, "");

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function run(command: string, ...args: string[]) {
  execFileSync(command, args, { stdio: "inherit" });
}

function lines(text: string) {
  return text.split("\n").filter(Boolean);
}

function manifestOf(folder: string) {
  return `packages/${folder}/package.json`;
}

function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(file, "utf8"));
}

function showManifest(revision: string, file: string): Manifest {
  return JSON.parse(git("show", `${revision}:${file}`));
}

/** Knope's 0.x releases bump the minor version only for breaking changes. */
export function peerRange(version: string) {
  return `${version.startsWith("0.") ? "~" : "^"}${version}`;
}

export function overrideArgs(input: string) {
  const value = input.trim();
  if (!value) return [];
  const [name, version, ...extra] = value.split("=");
  if (
    !workspaces.some((workspace) => workspace === name) ||
    !version ||
    !semver.test(version) ||
    extra.length
  )
    throw new Error(
      `Expected harmonia=X.Y.Z[-alpha.N] or solid=X.Y.Z[-alpha.N], got ${JSON.stringify(input)}`,
    );
  return ["--override-version", value];
}

export function distTag(version: string) {
  return semver.exec(version)?.[4] ?? "latest";
}

export function latestEntry(text: string, version: string) {
  const [first, second] = text.matchAll(heading);
  if (!first || first[1] !== version)
    throw new Error(
      `Expected the latest changelog entry to be ${version}, found ${first?.[1] ?? "none"}`,
    );
  const start = first.index + first[0].length;
  return { start, end: second?.index ?? text.length };
}

/** Link the pull request number and short commit hash that end each Knope change line. */
export function linkChanges(entry: string, resolveCommit: (short: string) => string) {
  return entry.replace(/(?: \(#(\d+)\))? \(`([0-9a-f]{7,40})`\)$/gm, (_, pull, short) => {
    const link = pull ? ` ([#${pull}](${repository}/pull/${pull}))` : "";
    return `${link} ([\`${short}\`](${repository}/commit/${resolveCommit(short)}))`;
  });
}

/**
 * Knope fills each prerelease entry with every change since the last stable release.
 * Drop the changes an earlier entry already lists, keeping Knope's layout.
 */
export function newChanges(entry: string, earlier: string) {
  const listed = new Set(Array.from(earlier.matchAll(/`([0-9a-f]{7,40})`/g), (match) => match[1]));
  const sections: string[] = [];
  for (const block of entry.trim().split(/\n(?=### )/)) {
    const lines = block.split("\n");
    const heading = lines[0]?.startsWith("### ") ? lines.shift() : undefined;
    const changes = lines.filter(
      (line) => line && !listed.has(/\(`([0-9a-f]{7,40})`\)$/.exec(line)?.[1] ?? ""),
    );
    if (changes.length) sections.push([heading, changes.join("\n")].filter(Boolean).join("\n\n"));
  }
  if (!sections.length) return "";
  return `${/^\s*/.exec(entry)?.[0]}${sections.join("\n\n")}${/\s*$/.exec(entry)?.[0]}`;
}

/** Keep only new changes in prerelease entries, and drop packages with none. */
function trimPrereleases() {
  const staged = new Set(lines(git("diff", "--cached", "--name-only")));
  for (const workspace of workspaces) {
    const files = folders[workspace].map(manifestOf);
    const changelog = `packages/${workspace}/CHANGELOG.md`;
    if (!staged.has(changelog)) continue;
    const { version } = readManifest(manifestOf(workspace));
    if (distTag(version) === "latest") continue;
    const text = readFileSync(changelog, "utf8");
    const { start, end } = latestEntry(text, version);
    const entry = newChanges(text.slice(start, end), text.slice(end));
    if (entry) {
      writeFileSync(changelog, text.slice(0, start) + entry + text.slice(end));
      git("add", "--", changelog);
    } else {
      console.log(`${workspace} has nothing new since its last prerelease.`);
      git("restore", "--source=HEAD", "--staged", "--worktree", "--", ...files, changelog);
    }
  }
}

/** Ignore the fields a release may change, so any other manifest edit is detectable. */
function releaseFields(manifest: Manifest) {
  const peers = manifest.peerDependencies && { ...manifest.peerDependencies, "harmonia.js": "" };
  return JSON.stringify({ ...manifest, version: "", peerDependencies: peers });
}

function latestTag(workspace: Workspace, base: string) {
  let latest: string | undefined;
  for (const tag of lines(git("tag", "--merged", base, "--list", `${workspace}/v*`))) {
    const version = tag.slice(workspace.length + 2);
    if (semver.test(version) && (!latest || Bun.semver.order(version, latest) > 0))
      latest = version;
  }
  return latest;
}

/** Stop new release PRs while a merged release still lacks its tag. */
function assertPublished() {
  for (const workspace of workspaces) {
    const changelog = `packages/${workspace}/CHANGELOG.md`;
    if (!existsSync(changelog)) continue;
    const { version } = readManifest(manifestOf(workspace));
    const [latest] = readFileSync(changelog, "utf8").matchAll(heading);
    const tag = `${workspace}/v${version}`;
    if (latest?.[1] === version && !git("tag", "--list", tag))
      throw new Error(
        `${tag} was merged but never published. Rerun the Release workflow for its merge commit, ` +
          `or push the ${tag} tag to that commit to skip the version.`,
      );
  }
}

/**
 * Validate the release in the staged Knope changes (prepare) or in the merge commit (publish).
 * Prepare also links commits in the changelog and syncs Solid's harmonia.js peer range.
 */
function plan(publishing: boolean) {
  const base = publishing ? "HEAD^" : "HEAD";
  const changed = new Set(
    lines(git("diff", "--name-only", ...(publishing ? [base, "HEAD"] : ["--cached"]))),
  );
  const { version: coreVersion } = readManifest(core);
  const releases: Release[] = [];
  for (const workspace of workspaces) {
    const files = folders[workspace].map(manifestOf);
    const changelog = `packages/${workspace}/CHANGELOG.md`;
    const updated = [...files, changelog].filter((file) => changed.delete(file));
    if (!updated.length) continue;
    if (updated.length !== files.length + 1)
      throw new Error(`Expected ${workspace} to update ${[...files, changelog].join(", ")}`);

    const { version } = readManifest(manifestOf(workspace));
    const packages = folders[workspace].map((folder) => {
      const file = manifestOf(folder);
      const before = showManifest(base, file);
      const manifest = readManifest(file);
      const { name } = manifest;
      if (
        name !== before.name ||
        manifest.version !== version ||
        !semver.test(version) ||
        Bun.semver.order(version, before.version) <= 0
      )
        throw new Error(
          `Invalid ${workspace} release: ${before.name}@${before.version} -> ${name}@${manifest.version}`,
        );
      if (publishing) {
        if (releaseFields(manifest) !== releaseFields(before))
          throw new Error(`${file} may only change its version and Solid's harmonia.js peer range`);
      } else {
        if (folder === "solid")
          manifest.peerDependencies = {
            ...manifest.peerDependencies,
            "harmonia.js": peerRange(coreVersion),
          };
        // Knope drops the final newline, which the formatter check would reject.
        writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
      }
      return { folder, name };
    });
    const tag = `${workspace}/v${version}`;
    const previous = latestTag(workspace, base);
    if (previous && Bun.semver.order(version, previous) <= 0)
      throw new Error(`${tag} must be newer than ${workspace}/v${previous}`);
    if (
      git("tag", "--list", tag) &&
      (!publishing || git("rev-parse", `${tag}^{commit}`) !== git("rev-parse", "HEAD"))
    )
      throw new Error(`${tag} already exists on another commit`);

    const text = readFileSync(changelog, "utf8");
    const { start, end } = latestEntry(text, version);
    let entry = text.slice(start, end);
    if (!publishing) {
      entry = linkChanges(entry, (short) => git("rev-parse", "--verify", `${short}^{commit}`));
      writeFileSync(changelog, text.slice(0, start) + entry + text.slice(end));
      git("add", "--", ...files, changelog);
    }
    releases.push({ workspace, packages, version, tag, previous, body: entry.trim() });
  }

  if (releases.length) {
    const range = readManifest(solid).peerDependencies?.["harmonia.js"];
    if (!range || !Bun.semver.satisfies(coreVersion, range))
      throw new Error(
        `@harmonia.js/solid's harmonia.js peer range ${range ?? "(missing)"} excludes ${coreVersion}. ` +
          "Release Solid too: land a solid-scoped change or run Release with solid=X.Y.Z.",
      );
  }
  changed.delete("bun.lock");
  if (publishing && (changed.size || !releases.length))
    throw new Error(
      `A release merge may only update package versions, changelogs and bun.lock. Unexpected: ${[...changed].join(", ") || "no releases"}`,
    );
  return releases;
}

function output(key: string, value: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

function prepare(override: string) {
  const args = overrideArgs(override);
  assertPublished();
  run("knope", "prepare-release", ...args);
  trimPrereleases();
  const releases = plan(false);
  if (!releases.length) {
    console.log("Nothing to release.");
    return;
  }
  run("bun", "install", "--lockfile-only", "--ignore-scripts");
  git("add", "--", "bun.lock");
  // The workflow reads this marker back from the PR so later pushes keep the override.
  const marker = args.length ? `<!-- knope-version: ${override.trim()} -->\n` : "";
  const body = releases.map((release) => `## ${release.tag}\n\n${release.body}`).join("\n\n");
  writeFileSync(notes, `${marker}${body}\n`);
  console.log(body);
  output("tags", releases.map((release) => release.tag).join(", "));
}

function pack(folder: string) {
  // Bun rewrites workspace: dependencies; npm pack would publish them verbatim.
  const destination = mkdtempSync(join(temp, `${folder}-`));
  execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--quiet", "--destination", destination], {
    cwd: `packages/${folder}`,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const [archive, ...extra] = readdirSync(destination);
  if (!archive?.endsWith(".tgz") || extra.length)
    throw new Error(`Expected one archive for ${folder}`);
  return join(destination, archive);
}

async function integrity(path: string) {
  const bytes = await Bun.file(path).bytes();
  return `sha512-${new Bun.CryptoHasher("sha512").update(bytes).digest("base64")}`;
}

function releaseNotes({ body, previous, tag, workspace }: Release) {
  if (!previous) return `${body}\n`;
  const range = `${workspace}/v${previous}...${tag}`;
  return `${body}\n\n**Full Changelog**: [${range}](${repository}/compare/${range})\n`;
}

async function publishToNpm(archive: string, name: string, version: string) {
  const local = await integrity(archive);
  // A retry skips npm only when the registry already has these exact bytes.
  const existing = await fetch(`${registry}/${encodeURIComponent(name)}/${version}`);
  if (existing.status === 404) {
    run(
      "npm",
      "publish",
      archive,
      // npm adds it by itself too, but then publishes without it if that fails.
      "--provenance",
      "--access",
      "public",
      "--tag",
      distTag(version),
      "--ignore-scripts",
    );
  } else if (!existing.ok) {
    throw new Error(`npm lookup for ${name}@${version} failed with ${existing.status}`);
  } else {
    const metadata: { dist?: { integrity?: string } } = JSON.parse(await existing.text());
    if (metadata.dist?.integrity !== local)
      throw new Error(`npm already has a different ${name}@${version}`);
    console.log(`${name}@${version} is already on npm.`);
  }
}

async function publish(releases: Release[]) {
  const sha = git("rev-parse", "HEAD");
  for (const release of releases) {
    const { version, tag } = release;
    const archives: string[] = [];
    for (const { folder, name } of release.packages) {
      const archive = pack(folder);
      await publishToNpm(archive, name, version);
      archives.push(archive);
    }

    if (
      git("tag", "--list", tag) &&
      Bun.spawnSync(["gh", "release", "view", tag], { stdout: "ignore" }).success
    ) {
      console.log(`GitHub release ${tag} already exists.`);
      continue;
    }
    writeFileSync(notes, releaseNotes(release));
    const create = ["release", "create", tag, "--target", sha, "--title", tag];
    if (distTag(version) !== "latest") create.push("--prerelease");
    // Otherwise GitHub picks whichever was created last.
    else create.push(`--latest=${release.workspace === "harmonia"}`);
    run("gh", ...create, "--notes-file", notes, ...archives);
  }
}

if (import.meta.main) {
  const [command, override = ""] = process.argv.slice(2);
  if (command === "prepare") {
    prepare(override);
  } else if (command === "publish") {
    const { GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_SHA } = process.env;
    if (
      GITHUB_EVENT_NAME !== "push" ||
      GITHUB_REF !== "refs/heads/main" ||
      GITHUB_SHA !== git("rev-parse", "HEAD")
    )
      throw new Error("Publishing requires the pushed main commit in GitHub Actions");
    await publish(plan(true));
  } else {
    throw new Error("Usage: bun tools/release.ts prepare [harmonia=X.Y.Z|solid=X.Y.Z] | publish");
  }
}
