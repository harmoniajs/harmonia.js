# @harmonia.js/solid

Write Discord messages in JSX. When a [Solid](https://www.solidjs.com) signal changes, the message changes with it.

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

No custom IDs, and no code to edit the message.

## Install

```sh
npm install harmonia.js@alpha @harmonia.js/solid@alpha discord.js solid-js
```

You need Solid 2. Write JSX in `.tsx` files and add this to `tsconfig.json`:

```json
{
  "compilerOptions": {
    "jsx": "preserve",
    "jsxImportSource": "@harmonia.js/solid"
  }
}
```

Then set up the JSX compiler for whatever runs your bot:

| Runs on         | Setup                                                           |
| --------------- | --------------------------------------------------------------- |
| Bun             | Add `preload = ["@harmonia.js/solid/preload"]` to `bunfig.toml` |
| Node.js 24.15+  | Run `node --import @harmonia.js/solid/register bot.tsx`         |
| Vite or Workers | Add `solid()` from `@harmonia.js/solid/vite` to `plugins`       |
| `Bun.build`     | Add `solid()` from `@harmonia.js/solid/bun` to `plugins`        |

## Three ways to send JSX

|             | What it's for                                                                              |
| ----------- | ------------------------------------------------------------------------------------------ |
| `view()`    | A live message. It lasts 15 minutes, or until the bot restarts.                            |
| `durable()` | A message whose state is saved. It lasts 24 hours, survives restarts and works on Workers. |
| `render()`  | A message that never changes.                                                              |

Only the person who opened a view can click its buttons, unless you pass `{ shared: true }`.

## Learn more

- [Solid views](https://github.com/harmoniajs/harmonia.js/blob/main/apps/docs/content/docs/ui/solid.mdx)
- [JSX components](https://github.com/harmoniajs/harmonia.js/blob/main/apps/docs/content/docs/ui/jsx.mdx)
- [Durable views](https://github.com/harmoniajs/harmonia.js/blob/main/apps/docs/content/docs/ui/durable.mdx)
- [A complete durable counter](https://github.com/harmoniajs/harmonia.js/blob/main/packages/solid/examples/counter.tsx)

The guides are also in the package, in `docs/`.
