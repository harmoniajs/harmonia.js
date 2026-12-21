# Harmonia

A typed Discord.js framework for slash commands, buttons, select menus, modals and guards.
Component state lives in a memory, file, Redis or Memcached store. Application commands can also
run over HTTP on Cloudflare Workers without a Gateway connection.

```ts
import { Client, GatewayIntentBits } from "discord.js";
import { Harmonia, command, defineModule } from "harmonia.js";
import { createMemoryStore } from "harmonia.js/stores/memory";

const ping = command({
  name: "ping",
  description: "Measure round-trip latency",
  run: ({ interaction }) => `Pong: ${interaction.client.ws.ping}ms`,
});

const app = new Harmonia({
  modules: [defineModule({ name: "core", commands: [ping] })],
  state: createMemoryStore(),
});

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await app.attach(client);
await client.login(process.env.DISCORD_TOKEN);
```

## Packages

- [`harmonia.js`](packages/harmonia): the framework, state stores and HTTP handler.
- [`@harmonia.js/solid`](packages/solid): Solid JSX for reactive Discord views. See the
  [counter example](packages/solid/examples/counter.tsx).

## Install

Harmonia is in alpha, so APIs can change between releases. It needs Node.js 24.15 or later and
Discord.js 14.22 or later.

```sh
npm install harmonia.js@alpha discord.js
```

## Guides

Start with the [quickstart](apps/docs/content/docs/quickstart.mdx), which also deploys the command
to Discord. Each package includes its [guides](apps/docs/content/docs) as MDX in `docs/`.

[Development and releases](CONTRIBUTING.md)
