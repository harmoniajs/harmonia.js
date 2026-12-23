<p align="center">
  <img src="apps/docs/public/favicon.svg" width="72" alt="">
</p>

<h1 align="center">Harmonia</h1>

<p align="center">
  <b>The TypeScript metaframework for Discord bots.</b><br>
  Write commands, buttons and modals as typed functions that return the reply, and messages as JSX components. It runs on your Discord.js client, or over HTTP on Workers.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/harmonia.js"><img src="https://img.shields.io/npm/v/harmonia.js/alpha?label=npm" alt="npm version"></a>
  <a href="https://github.com/harmoniajs/harmonia.js/actions/workflows/release.yml"><img src="https://github.com/harmoniajs/harmonia.js/actions/workflows/release.yml/badge.svg" alt="CI and release status"></a>
  <a href="packages/harmonia/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <a href="apps/docs/content/docs/quickstart.mdx"><b>Quickstart</b></a> ·
  <a href="apps/docs/content/docs">Guides</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

## A button that survives a restart

```ts
import { Harmonia, button, command, defineModule, option } from "harmonia.js";
import { createFileStore } from "harmonia.js/stores/file";
import * as ui from "harmonia.js/ui";
import { z } from "zod";

const accept = button({
  id: "accept-invite",
  state: z.object({ game: z.string() }),
  run: ({ state }) => `You're in for ${state.game}!`,
});

const invite = command({
  name: "invite",
  description: "Invite someone to a game",
  options: { user: option.user("Who to invite"), game: option.string("What to play") },
  async run({ options }) {
    const join = await accept.make({
      ownerId: options.user.id,
      label: "Accept",
      state: { game: options.game },
    });
    return { content: `${options.user}, up for ${options.game}?`, components: [ui.row(join)] };
  },
});

export const app = new Harmonia({
  modules: [defineModule({ commands: [invite], components: [accept] })],
  state: createFileStore({ file: "./data/harmonia.sqlite" }),
});
```

Only the invited person can press Accept. The button works for 24 hours, restarts included, and you didn't write a custom ID, an ownership check or a database table. To try it, attach `app` to your Discord.js client and publish the command. The [quickstart](apps/docs/content/docs/quickstart.mdx#publish-it-to-discord) shows both.

## Messages in JSX

With [`@harmonia.js/solid`](packages/solid), you can write a message as a [Solid](https://www.solidjs.com) component. When a signal changes, Harmonia edits the message:

```tsx
import { Button, Container, Heading, Mention, Row, Text, view } from "@harmonia.js/solid";
import { command } from "harmonia.js";
import { createSignal, Show } from "solid-js";

function BrokenBuild() {
  const [fixer, setFixer] = createSignal<string>();
  return (
    <Container accentColor={fixer() ? "#57f287" : "#ed4245"}>
      <Heading level={2}>The build is broken</Heading>
      <Show when={fixer()} fallback="Nobody is on it.">
        {(id) => (
          <Text>
            <Mention user={id()} /> is on it.
          </Text>
        )}
      </Show>
      <Row>
        <Button onClick={({ userId }) => setFixer(userId)}>I've got it</Button>
      </Row>
    </Container>
  );
}

export const broken = command({
  name: "broken",
  description: "Tell the channel the build is broken",
  run: () => view(() => <BrokenBuild />, { shared: true }),
});
```

Press the button and the card turns green with your name on it. `shared: true` lets anyone press it, and you didn't write any code to edit the message. A `view()` lasts 15 minutes. A [`durable()`](apps/docs/content/docs/ui/durable.mdx) view saves its state and survives restarts. JSX needs [some setup](apps/docs/content/docs/ui/solid.mdx#set-up).

## Already handled

- When two people click a durable view at once, even on different processes, the first change is saved and the other person is told to try again.
- What a guard loads arrives in `run`, with its type.
- A durable view's JSX runs on Workers, where nothing stays in memory between clicks.
- You return a value, and Harmonia works out whether Discord needs a reply, an edit or a follow-up.
- Replies don't ping anyone unless you ask.

## Install

```sh
npm install harmonia.js@alpha discord.js zod
```

For JSX, add `@harmonia.js/solid@alpha solid-js`. You need Node.js 24.15 or Bun 1.4, or later. Zod is what the first example uses; any [Standard Schema](https://standardschema.dev) library works. Commands, components and stores are in [`harmonia.js`](packages/harmonia), JSX in [`@harmonia.js/solid`](packages/solid).

Harmonia is in alpha, so APIs can change between releases.

## Guides

| Topic                                   | Guides                                                                                                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slash, user and message commands        | [Commands](apps/docs/content/docs/%28commands%29/commands.mdx), [options](apps/docs/content/docs/%28commands%29/options.mdx), [publishing](apps/docs/content/docs/%28commands%29/deployment.mdx)   |
| Buttons, select menus and modals        | [Buttons](apps/docs/content/docs/%28components%29/components.mdx), [menus](apps/docs/content/docs/%28components%29/select-menus.mdx), [modals](apps/docs/content/docs/%28components%29/modals.mdx) |
| Permission checks and error handling    | [Guards](apps/docs/content/docs/%28interactions%29/guards.mdx), [replies and errors](apps/docs/content/docs/%28interactions%29/responses.mdx)                                                      |
| Saved state in SQLite, Redis and others | [State stores](apps/docs/content/docs/stores/index.mdx)                                                                                                                                            |
| HTTP on Workers or any Fetch server     | [HTTP and Workers](apps/docs/content/docs/%28application%29/http.mdx)                                                                                                                              |
| Live and durable JSX messages           | [Solid views](apps/docs/content/docs/ui/solid.mdx), [components](apps/docs/content/docs/ui/jsx.mdx), [a durable counter](packages/solid/examples/counter.tsx)                                      |
| Modules and Discord.js events           | [Modules](apps/docs/content/docs/%28application%29/modules.mdx)                                                                                                                                    |

Harmonia answers interactions. For Discord's other events, a module's `setup` gets your Discord.js client, so its [event listeners](apps/docs/content/docs/%28application%29/modules.mdx#listen-to-other-events) can live next to its commands.

## Contributing

Contributions are very welcome, and alpha is the best time: an awkward API can still be changed. Bug reports, guides that lost you, "this should be easier" and pull requests all help. [Open an issue](https://github.com/harmoniajs/harmonia.js/issues), or read [CONTRIBUTING.md](CONTRIBUTING.md) to get the code running.

## License

[MIT](packages/harmonia/LICENSE)
