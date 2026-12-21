# Harmonia

Write Discord slash commands, buttons and modals as typed functions. What a function returns is the reply.

```ts
import { command, option } from "harmonia.js";

const greet = command({
  name: "greet",
  description: "Greet someone",
  options: { user: option.user("Who to greet") },
  run: ({ options }) => `Hello, ${options.user.displayName}!`,
});
```

It works with your existing Discord.js client, or over HTTP on Cloudflare Workers. Harmonia is in alpha, so APIs can change between releases.

**[Get started](apps/docs/content/docs/quickstart.mdx)** or read the [guides](apps/docs/content/docs).

| Package                                | What it is                                        |
| -------------------------------------- | ------------------------------------------------- |
| [`harmonia.js`](packages/harmonia)     | Commands, components, stores and the HTTP handler |
| [`@harmonia.js/solid`](packages/solid) | Messages that update themselves, written in JSX   |

To work on Harmonia itself, see [CONTRIBUTING.md](CONTRIBUTING.md).
