# Contributing

## Setup

Use Bun 1.5 and Node.js 24.15 or later.

```sh
bun install
bun run build
```

`packages/harmonia` is `harmonia.js` and `packages/solid` is `@harmonia.js/solid`. The guides are in
`apps/docs/content/docs`; run `bun run docs:dev` to preview them on the docs site.

Each package build copies the guides into its `docs/` folder and points links between guides at
the MDX files. The build fails on a link that doesn't match a guide.

## Checks

```sh
bun run fmt
bun run lint
bun run typecheck
bun run test
```

`bun run typecheck` also checks the TypeScript examples in the guides and READMEs. They're checked
inside the small app in [tools/examples](tools/examples), so if an example uses something it doesn't
define, add it there.

CI also builds both packages, checks them with publint, consumer type tests and Node and Bun smoke
tests, and builds the docs site. The [autofix.ci app](https://github.com/apps/autofix-ci/installations/new)
pushes formatting and lint fixes to pull requests.

## Pull requests

Pull requests are squash-merged, so the title becomes the commit that decides what gets released.
Use a [Conventional Commits](https://www.conventionalcommits.org) title. The scope picks the
package:

| Scope                                                                  | Releases             |
| ---------------------------------------------------------------------- | -------------------- |
| `solid`                                                                | `@harmonia.js/solid` |
| A core scope from [knope.toml](knope.toml), such as `http` or `stores` | `harmonia.js`        |
| None, or `all`                                                         | Both                 |
| Anything else, such as `docs` or `ci`                                  | Neither              |

The type picks the version bump. Other types, such as `docs:`, `test:` or `chore:`, don't release
anything.

| Commit                     | Before 1.0 | 1.0 and later |
| -------------------------- | ---------- | ------------- |
| `fix:`                     | Patch      | Patch         |
| `feat:`                    | Patch      | Minor         |
| Breaking change (`feat!:`) | Minor      | Major         |

## Releases

After CI passes on `main`, the **Release** workflow runs [Knope](https://knope.tech) and opens or
updates one signed release pull request from `automation/release`. It updates versions, changelogs,
`bun.lock` and Solid's `harmonia.js` peer range. Its CI runs wait for a maintainer to approve them in
the merge box. Approving is optional: CI runs again on `main` before publishing, and unapproved runs
show as failed once the pull request merges.

Merging it publishes each updated package to npm through trusted publishing and creates a GitHub
release, such as `harmonia/v0.1.0-alpha.1`, with the published archive.

### Alphas

While [knope.toml](knope.toml) sets `prerelease_label = "alpha"`, releases are versions such as
`0.1.0-alpha.2` on npm's `alpha` tag. Each alpha lists only what's new since the previous one, and
a package with nothing new isn't released. Remove the label to release `0.1.0` to `latest`, with a
changelog covering every alpha.

### Overriding a version

Go to **Actions → Release → Run workflow** on `main` and enter `harmonia=0.1.0-alpha.4` or
`solid=0.1.0`. The override stays on the release pull request until it merges. Run the workflow
with a blank version to go back to automatic bumps.

### Solid's peer range

Solid accepts core releases up to the next breaking change, with `~` before 1.0 and `^` after. If
a core release would fall outside that range, the **Release** workflow fails until Solid is released
too, through a `solid` change or an override.

### When publishing fails

Rerun the failed jobs. A retry skips versions npm already has and releases GitHub already has, and
stops if npm has different bytes for the same version. New release pull requests wait until the
merged release is published. To skip a version that can't be published, push its tag, such as
`solid/v0.1.0-alpha.2`, to the merge commit.

## Repository setup

Maintainers set these up once:

- Allow GitHub Actions to create pull requests in **Settings → Actions → General**.
- Install the [autofix.ci app](https://github.com/apps/autofix-ci/installations/new).

Both packages trust `release.yml` to publish to npm. Renaming or moving the workflow breaks
publishing until each package trusts the new file.
