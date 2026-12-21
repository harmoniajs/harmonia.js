# @harmonia.js/solid

Build interactive Discord messages with Solid 2. Return a view from a Harmonia handler and the message updates when its signals change.

```tsx
import { Button, view } from "@harmonia.js/solid";
import { command } from "harmonia.js";
import { createSignal } from "solid-js";

export const count = command({
  name: "count",
  description: "Start a counter",
  run: () =>
    view(() => {
      const [count, setCount] = createSignal(0);
      return <Button onClick={() => setCount((n) => n + 1)}>Count: {count()}</Button>;
    }),
});
```

## Setup

```sh
bun add harmonia.js @harmonia.js/solid discord.js solid-js
```

Use `.tsx` files and set `"jsx": "preserve"` and `"jsxImportSource": "@harmonia.js/solid"` in `compilerOptions`.

On Bun, add this to `bunfig.toml`:

```toml
preload = ["@harmonia.js/solid/preload"]

[test]
preload = ["@harmonia.js/solid/preload"]
```

On Node 24.15+, use ESM and run `node --import @harmonia.js/solid/register src/bot.tsx`.

On Cloudflare Workers, or anything else built with Vite, add `solid()` from `@harmonia.js/solid/vite` to `plugins`.

## Choose a lifetime

- `render(() => <Text>Hello</Text>)` returns a static Discord.js reply.
- `view(() => <Counter />)` keeps a live message in memory for up to 15 minutes. It needs a process that stays running.
- `durable({ id, state, render })` saves state for up to 24 hours. Register the definition in your module's `views` and use a persistent store. It works over HTTP on Workers. Bring any Standard Schema validator that preserves your JSON state.

Only the person who opened a view can use its controls by default. Pass `{ shared: true }` to share it.

See the [Solid guide](../../apps/docs/content/docs/ui/solid.mdx) and [durable counter](examples/counter.tsx). The npm package includes the guide in `docs/solid.mdx`.
