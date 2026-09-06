export {};

const apiKey = process.env.POSTHOG_CLI_API_KEY;

if (!apiKey) {
  console.info("Skipping PostHog source maps: POSTHOG_CLI_API_KEY is not set.");
  process.exit(0);
}

const releaseVersion = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA;
const command = [
  "posthog-cli",
  "sourcemap",
  "process",
  "--directory",
  "out/_next/static",
  "--release-name",
  "harmonia.js-docs",
  "--delete-after",
];

if (releaseVersion) command.push("--release-version", releaseVersion);

const child = Bun.spawn(command, {
  env: {
    ...process.env,
    POSTHOG_CLI_HOST: "https://us.posthog.com",
    POSTHOG_CLI_PROJECT_ID: "587117",
  },
  stderr: "inherit",
  stdout: "inherit",
});
const exitCode = await child.exited;

if (exitCode !== 0) {
  throw new Error(`PostHog source-map upload failed with exit code ${exitCode}`);
}
