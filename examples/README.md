# Examples

Complete bots to read, run or copy.

| Example              | What it shows                                                 |
| -------------------- | ------------------------------------------------------------- |
| [Poll](poll)         | A form, and a JSX message that everyone can click             |
| [Tickets](tickets)   | A button that never expires, a guard, and private threads     |
| [Webhooks](webhooks) | A Worker that saves Discord authorizations in D1 with Drizzle |

## Run one

For Webhooks, follow [the Worker's setup](webhooks). For Poll and Tickets:

You need [Bun](https://bun.sh) 1.5 or later, and an application from the [Discord developer portal](https://discord.com/developers/applications) with its bot added to your test server.

```sh
cd examples/poll
bun install
cp .env.example .env
```

Fill in `.env`. `DISCORD_GUILD_ID` is your test server's ID. Then publish the commands and start the bot:

```sh
bun run deploy
bun run start
```

`bun run test` tries the bot without Discord.

Every folder works on its own, so you can copy one and turn it into your own bot.
