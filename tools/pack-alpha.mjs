import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const version = process.argv[2];
if (!/^0\.1\.0-alpha\.(0|[1-9]\d*)$/.test(version)) {
  throw new Error("Provide an alpha version, e.g. bun run alpha:pack 0.1.0-alpha.0");
}

// Keep prerelease versions out of the workspace lockfile and Release Please manifests.
const output = resolve("dist/alpha", version);
mkdirSync(output, { recursive: true });
const staging = mkdtempSync(join(tmpdir(), "harmonia-alpha-"));
try {
  for (const name of ["harmonia", "solid"]) {
    const source = join("packages", name);
    const destination = join(staging, name);
    const manifest = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
    for (const file of manifest.files) {
      cpSync(join(source, file), join(destination, file), { recursive: true });
    }

    manifest.version = version;
    manifest.publishConfig = { access: "public", tag: "alpha" };
    delete manifest.scripts;
    delete manifest.devDependencies;
    manifest.files.push("docs");
    const docs = join(destination, "docs");
    if (name === "solid") {
      manifest.peerDependencies["harmonia.js"] = version;
      cpSync("apps/docs/content/docs/ui/solid.mdx", join(docs, "solid.mdx"));
    } else {
      cpSync("apps/docs/content/docs", docs, { recursive: true });
    }
    const readme = join(destination, "README.md");
    const intro = `> Alpha ${version}. APIs may change between builds. Install with \`npm install ${manifest.name}@alpha\`. Offline guides are included in \`docs/\`.\n\n`;
    writeFileSync(readme, intro + readFileSync(readme, "utf8"));
    writeFileSync(join(destination, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
    execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", output, "--silent"], {
      cwd: destination,
      stdio: "inherit",
    });
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
