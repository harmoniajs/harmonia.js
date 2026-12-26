# Webhook events

A [Cloudflare Worker](src/index.ts) that logs when someone adds or removes your Discord app.

Discord sends events over HTTP, so you don't need a bot token or a Gateway connection.

## Run it

```sh
bun install
bun run check
bun run test
```

Copy your app's **Public Key** from the [Discord developer portal](https://discord.com/developers/applications) into `DISCORD_PUBLIC_KEY` in [cloudflare.config.ts](cloudflare.config.ts).

```sh
bunx cf auth login
bun run deploy
```

In the developer portal, open **Webhooks**, enter your Worker's URL and enable events. Select both events and save:

- Application Authorized
- Application Deauthorized

With **User Install** enabled under **Installation**, add the app to your account, then remove it from **User Settings → Authorized Apps**. Both events should appear in your Worker's logs.
