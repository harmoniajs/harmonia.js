# Contributing

Found a bug, or something that should be easier? [Open an issue](https://github.com/harmoniajs/harmonia.js/issues/new/choose). Small fixes can go straight to a pull request. For a new feature or a different API, open an issue first, so we can agree on how it looks before you write it.

## Get it running

You only need [Bun](https://bun.com) 1.5 or later.

```sh
git clone https://github.com/harmoniajs/harmonia.js
cd harmonia.js
bun install
bun run test
```

| Folder                   | What's in it         |
| ------------------------ | -------------------- |
| `packages/harmonia`      | `harmonia.js`        |
| `packages/solid`         | `@harmonia.js/solid` |
| `packages/create`        | `create-harmonia.js` |
| `apps/docs/content/docs` | The guides           |
| `examples`               | Complete bots        |

## Test your change

You don't need a bot token. [`testBot()`](https://harmonia.js.org/docs/testing/) runs commands in a simulated Discord:

```ts
import { expect, test } from "bun:test";
import { command } from "../src/index.js";
import { testBot } from "../src/testing.js";

test("replies with text", async () => {
  const ping = command({ name: "ping", description: "Check the bot", run: () => "Pong!" });
  const bot = testBot({ modules: [{ commands: [ping] }] });

  const reply = await bot.command("ping");
  expect(reply.content).toBe("Pong!");
});
```

Most features work both on the Gateway and over HTTP, so test both. [`testing.test.ts`](packages/harmonia/test/testing.test.ts) shows how to run one test on each. Code for HTTP can't import `discord.js`, because those bots don't install it.

## Change a guide

`bun run docs:dev` shows the docs site while you write.

The examples are type-checked. If yours uses something it doesn't define, such as a database, export it from a file with the guide's name in [`tools/examples/pages`](tools/examples/pages).

## Open a pull request

```sh
bun run typecheck
bun run lint
bun run test
```

CI runs these too, and fixes the formatting for you.

The title ends up in the changelog and decides what gets released:

| Title                    | Releases             |
| ------------------------ | -------------------- |
| `fix(http): ...`         | `harmonia.js`        |
| `feat(solid): ...`       | `@harmonia.js/solid` |
| `feat: ...`              | Both                 |
| `docs: ...`, `test: ...` | Nothing              |

`create-harmonia.js` is released with every `harmonia.js`. The other scopes for `harmonia.js` are in [`knope.toml`](knope.toml). If people have to change their bot's code, add a `!`, like `feat(http)!: ...`.
