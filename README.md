# Harmonia

Harmonia is a typed Discord.js framework for commands, components, guards, state, and plain-object UI composition.

The public package is [`harmonia.js`](./packages/harmonia).

[`@harmonia.js/solid`](./packages/solid) adds Solid JSX, reactive Discord views, and restart-safe view state. See its [counter example](./packages/solid/examples/counter.tsx).

## Releases

### Alpha builds

Run `bun run alpha:pack 0.1.0-alpha.0` to build both packages into `dist/alpha/0.1.0-alpha.0/`.
The archives include TypeScript source, compiled modules, declarations, offline MDX guides,
READMEs and licenses. Solid requires the matching core alpha. The command leaves workspace
versions and the release manifest unchanged.

To stage an alpha, give `harmoniajs/harmonia.js`'s `alpha.yml` workflow **stage publish**
permission under each package's npm trusted publisher settings. Run **Stage npm alpha** on
`main` for core, then Solid, with the same unused version. If a new package has no publisher
settings yet, a maintainer with access to its scope can stage the first build locally with
`npm stage publish ./path/to/package.tgz --access public --tag alpha` (npm 11.15+).

Review the contents and the `alpha` tag under **Staged Packages** on npm before approving
with 2FA. Approve core first. The `alpha` tag is public; anyone can install it.

### Regular releases

Publishable workspaces use independent semantic versions. Release Please opens one release pull
request per changed package from Conventional Commits; merging one creates that package's GitHub
release and publishes only that package to npm.

Publishing uses npm trusted publishing rather than an npm token. Each package must authorize
`.github/workflows/release.yml` as its trusted GitHub Actions publisher. Setting the optional
`RELEASE_PLEASE_TOKEN` repository secret to a GitHub App or fine-grained user token allows CI to run
on Release Please pull requests; without it, release creation and npm publishing still work through
the built-in `GITHUB_TOKEN`.

Install the [autofix.ci GitHub App](https://github.com/apps/autofix-ci/installations/new) to let the
read-only `.github/workflows/autofix.yml` workflow apply Oxlint fixes and Oxfmt formatting to pull
requests.
