# My bot

A Discord bot built with [Harmonia](https://harmonia.js.org).

## Run it

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications) and add its bot to your test server.
2. Fill in `.env`.
3. Publish the commands, then start the bot:

```sh
bun run deploy
bun start
```

Type `/roll` in your server. After you add a command or change its name, description or options, run `bun run deploy` again.

`bun test` tries the commands without Discord.

## What's in it

| File                                                   | What it does                |
| ------------------------------------------------------ | --------------------------- |
| [`src/modules/dice.ts`](src/modules/dice.ts)           | `/roll`, and its button     |
| [`src/modules/dice.test.ts`](src/modules/dice.test.ts) | Rolls a die without Discord |
| [`src/app.ts`](src/app.ts)                             | Lists your modules          |
| [`src/bot.ts`](src/bot.ts)                             | Starts the bot              |
| [`src/deploy.ts`](src/deploy.ts)                       | Publishes the commands      |

To add your own, put a file next to `dice.ts` and list it in `app.ts`. The [guides](https://harmonia.js.org/docs/) show what else a module can do.
