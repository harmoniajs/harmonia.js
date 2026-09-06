# harmonia.js docs

## Production analytics

Set these variables in the production build environment:

- `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`: public project token used by the browser SDK.
- `NEXT_PUBLIC_POSTHOG_HOST`: ingestion host, currently `https://us.i.posthog.com`.
- `POSTHOG_CLI_API_KEY`: private personal API key with `error_tracking:write` and
  `organization:read` scopes.

`bun run build` generates the static export, then uploads browser source maps to PostHog when
`POSTHOG_CLI_API_KEY` is present. The upload is associated with the Cloudflare Pages commit SHA and
the source maps are removed from the deployed output after upload.
