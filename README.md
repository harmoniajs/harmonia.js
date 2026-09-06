# Harmonia

Harmonia is a typed Discord.js framework for commands, components, guards, state, and plain-object UI composition.

The public package is [`harmonia.js`](./packages/harmonia).

[`@harmonia.js/solid`](./packages/solid) adds Solid JSX, reactive Discord views, and restart-safe view state. See its [counter example](./packages/solid/examples/counter.tsx).

## Releases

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
