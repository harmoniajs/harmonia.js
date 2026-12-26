<p align="center">
  <img src="apps/docs/src/app/icon.svg" width="72" alt="">
</p>

<h1 align="center">Harmonia</h1>

<p align="center">
  <b>The TypeScript framework for Discord bots.</b><br>
  Typed commands, buttons, modals and JSX messages, on Discord.js or plain HTTP.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/harmonia.js"><img src="https://img.shields.io/npm/v/harmonia.js?label=npm" alt="npm version"></a>
  <a href="https://github.com/harmoniajs/harmonia.js/actions/workflows/release.yml"><img src="https://github.com/harmoniajs/harmonia.js/actions/workflows/release.yml/badge.svg" alt="CI and release status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://harmonia.js.org/docs/quickstart/"><b>Quickstart</b></a> ·
  <a href="https://harmonia.js.org/docs/">Guides</a> ·
  <a href="examples">Examples</a> ·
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
  run({ options }) {
    const join = accept({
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

Only the invited person can press Accept. The button works for 24 hours, restarts included, and you didn't write a custom ID, an ownership check or a database table. To try it, attach `app` to your Discord.js client and publish the command. The [quickstart](https://harmonia.js.org/docs/quickstart/#publish-it-to-discord) shows both.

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

Press the button and the card turns green with your name on it. `shared: true` lets anyone press it, and you didn't write any code to edit the message. A `view()` lasts 15 minutes. A [`durable()`](https://harmonia.js.org/docs/ui/durable/) view saves its state and survives restarts. JSX needs [some setup](https://harmonia.js.org/docs/ui/solid/#set-up).

## Already handled

- When two people click a durable view at once, even on different processes, the first change is saved and the other person is told to try again.
- What a guard loads arrives in `run` as `guards`, with its type.
- A durable view's JSX runs on Workers, where nothing stays in memory between clicks.
- You return a value, and Harmonia works out whether Discord needs a reply, an edit or a follow-up.
- Replies don't ping anyone unless you ask.

## Start a bot

```sh
bun create harmonia.js my-bot
```

You get a small bot with a command, a button and a test. Fill in its `.env`, and it's ready to run.

## Add it to your bot

```sh
npm install harmonia.js discord.js zod
```

For JSX, add `@harmonia.js/solid solid-js`. You need Node.js 24.15 or Bun 1.5, or later. Zod is what the first example uses; any [Standard Schema](https://standardschema.dev) library works. Commands, components and stores are in [`harmonia.js`](packages/harmonia), JSX in [`@harmonia.js/solid`](packages/solid).

> [!NOTE]
> Harmonia isn't at 1.0 yet, so updates can change the API and break buttons you've already sent.

## Guides

| Topic                                   | Guides                                                                                                                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slash, user and message commands        | [Commands](https://harmonia.js.org/docs/commands/), [options](https://harmonia.js.org/docs/options/), [publishing](https://harmonia.js.org/docs/deployment/)                                                     |
| Buttons, select menus and modals        | [Buttons](https://harmonia.js.org/docs/components/), [menus](https://harmonia.js.org/docs/select-menus/), [modals](https://harmonia.js.org/docs/modals/), [pagination](https://harmonia.js.org/docs/pagination/) |
| Permission checks, cooldowns and errors | [Guards](https://harmonia.js.org/docs/guards/), [cooldowns](https://harmonia.js.org/docs/cooldowns/), [replies and errors](https://harmonia.js.org/docs/responses/)                                              |
| Saved state in SQLite, Redis and others | [State stores](https://harmonia.js.org/docs/stores/)                                                                                                                                                             |
| HTTP on Workers or any Fetch server     | [HTTP and Workers](https://harmonia.js.org/docs/http/), [webhook example](examples/webhooks)                                                                                                                     |
| Live and durable JSX messages           | [Solid views](https://harmonia.js.org/docs/ui/solid/), [components](https://harmonia.js.org/docs/ui/jsx/), [a poll](examples/poll)                                                                               |
| Replies in several languages            | [Translations](https://harmonia.js.org/docs/translations/)                                                                                                                                                       |
| Modules and Discord.js events           | [Modules](https://harmonia.js.org/docs/modules/)                                                                                                                                                                 |

Over HTTP, `event()` handles [Discord webhook events](https://harmonia.js.org/docs/http/#webhook-events). On the Gateway, a module's `setup` gets your Discord.js client, so its [event listeners](https://harmonia.js.org/docs/modules/#listen-to-other-events) can live next to its commands.

## Contributing

Contributions are very welcome, and now is the best time: before 1.0, an awkward API can still be changed. Bug reports, guides that lost you, "this should be easier" and pull requests all help. [Open an issue](https://github.com/harmoniajs/harmonia.js/issues), or read [CONTRIBUTING.md](CONTRIBUTING.md) to get the code running.

## License

[MIT](LICENSE)
