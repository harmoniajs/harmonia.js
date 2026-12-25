# harmonia.js

The TypeScript framework for Discord bots. Typed commands, buttons, modals and JSX messages, on Discord.js or plain HTTP.

```ts
import { button, command, defineModule, option } from "harmonia.js";
import * as ui from "harmonia.js/ui";
import { z } from "zod";

const accept = button({
  id: "accept-invite",
  state: z.object({ game: z.string() }),
  update: true,
  run: ({ state }) => ({ content: `You're in for ${state.game}!`, components: [] }),
});

const invite = command({
  name: "invite",
  description: "Invite someone to a game",
  options: { user: option.user("Who to invite"), game: option.string("What to play") },
  async run({ options }) {
    const button = await accept.make({
      ownerId: options.user.id,
      label: "Accept",
      state: { game: options.game },
    });
    return { content: `${options.user}, up for ${options.game}?`, components: [ui.row(button)] };
  },
});

export default defineModule({ name: "games", commands: [invite], components: [accept] });
```

Only the invited person can click the button. It still knows which game it's for after the bot restarts.

- Options, saved data and submitted fields are typed.
- Works with your existing Discord.js client, or over HTTP on Cloudflare Workers.
- Saves data in memory, SQLite, Redis, Memcached or your own database.
- Has [pagination](https://harmonia.js.org/docs/pagination/), [cooldowns](https://harmonia.js.org/docs/cooldowns/), [guards](https://harmonia.js.org/docs/guards/) for permission checks, and one place to handle errors.

## Install

```sh
npm install harmonia.js discord.js zod
```

`zod` is for the example's saved data, and any [Standard Schema](https://standardschema.dev) library works. You need Node.js 24.15 or Bun 1.5, or later.

Harmonia isn't at 1.0 yet, so updates can change the API and break buttons you've already sent.

## Run it

```ts
import { Client, GatewayIntentBits } from "discord.js";
import { Harmonia } from "harmonia.js";
import { createFileStore } from "harmonia.js/stores/file";
import games from "./games";

const app = new Harmonia({
  modules: [games],
  state: createFileStore({ file: "./data/harmonia.sqlite" }),
});

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await app.attach(client);
await client.login(process.env.DISCORD_TOKEN);
```

Discord also has to know about your commands. The [quickstart](https://harmonia.js.org/docs/quickstart/) shows how to publish them.

## On Cloudflare Workers

`harmonia.js/http` answers interactions without a Gateway connection:

```ts
import { command, createHandler, option } from "harmonia.js/http";

const roll = command({
  name: "roll",
  description: "Roll a die",
  options: { sides: option.integer("How many sides", { minValue: 2 }).default(6) },
  run: ({ options }) => `You rolled ${1 + Math.floor(Math.random() * options.sides)}.`,
});

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  commands: [roll],
});
```

See [HTTP and Workers](https://harmonia.js.org/docs/http/).

## Learn more

- [Commands](https://harmonia.js.org/docs/commands/) and [options](https://harmonia.js.org/docs/options/)
- [Buttons](https://harmonia.js.org/docs/components/), [select menus](https://harmonia.js.org/docs/select-menus/) and [modals](https://harmonia.js.org/docs/modals/)
- [Replies and errors](https://harmonia.js.org/docs/responses/)
- [Translations](https://harmonia.js.org/docs/translations/)
- [Testing](https://harmonia.js.org/docs/testing/) without a token or a server
- [State stores](https://harmonia.js.org/docs/stores/)
- [`@harmonia.js/solid`](https://www.npmjs.com/package/@harmonia.js/solid), for messages that update themselves

The guides are also in the package, in `docs/`.
