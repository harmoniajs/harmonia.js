# Webhook events

When someone adds your Discord app, [a Cloudflare Worker](src/index.ts) saves their ID and username in D1 with Drizzle. [The handler](src/authorized.ts) uses the event's timestamp so a late delivery can't overwrite a newer username.

## Try it locally

Use Bun 1.5 or later and Node.js 24 LTS (24.11 or later) for the Cloudflare CLI.

```sh
bun install
bun run check
bun run test
```

The [test](test/authorized.vitest.ts) runs in Workers with local D1. It sends a signed event, changes the username and replays the original delivery. You don't need a Discord or Cloudflare account.

## Connect it to Discord

Copy your app's **Public Key** from the [Discord developer portal](https://discord.com/developers/applications) into `DISCORD_PUBLIC_KEY` in [cloudflare.config.ts](cloudflare.config.ts). Leave the bot token out.

```sh
bunx cf auth login
bunx cf d1 create --name harmonia-webhooks
```

Set `DB_ID` to the database ID from that command, create the [users table](src/schema.ts) and deploy:

```sh
bunx cf d1 migrations apply "$DB_ID"
bun run deploy
```

In the developer portal, open **Webhooks**, enter the Worker's URL, enable events, select **Application Authorized** and save. Add the app to your account or a server, then check D1:

```sh
bunx cf d1 raw "$DB_ID" --sql "SELECT id, username FROM users"
```
