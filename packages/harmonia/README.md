# harmonia.js

A typed Discord.js framework for commands, components, guards, persisted interaction state, and plain-object UI composition.

This package is under active development. It includes the guides as MDX in `docs/`.

## Discord over HTTP

`harmonia.js/http` exports a Fetch handler for commands, buttons, select menus, modals, autocomplete
and Solid views. It uses Web Crypto and runs on Cloudflare Workers without a Gateway connection or
Node compatibility flags.

```ts
import { createHandler, messageCommand } from "harmonia.js/http";

const audioDetails = messageCommand({
  name: "Audio details",
  ephemeral: true,
  run({ target }) {
    const audio = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
    return audio ? `${audio.filename} (${audio.size} bytes)` : "Select a voice message.";
  },
});

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  install: "user",
  commands: [audioDetails],
});
```

1. Enable User Install with `applications.commands` in the Discord developer portal. Set
   `DISCORD_PUBLIC_KEY` to the application's hex public key and deploy the Worker.
2. Set Discord's Interactions Endpoint URL to the Worker URL. Harmonia verifies the signature
   over the original request bytes, rejects timestamps more than five minutes away, and answers PING.
   Discord sends interactions to this URL instead of the Gateway for the entire application.
3. Import the default export as `app` in your deployment script and pass it to `deployCommands`
   from `harmonia.js/deployment` with `scope: "global"`, `applicationId`, and `token`.
   This replaces **all** global commands. Keep the bot token in the deployment environment.

Define commands with `messageCommand()`, `userCommand()`, or `command()`. Handlers receive
`{ interaction, env }` plus `target` for message and user commands or `options` for slash commands.
These are Discord API payloads: attachments are arrays and keys use `snake_case`. On Workers, `env`
is the generated `Env` type; elsewhere, augment `Register` from `harmonia.js/http`. Slash command
definitions accept Discord's JSON options. `install: "user"` makes commands available in every
context; set `install` and `contexts` per command to narrow that.

Guards run before Harmonia answers Discord. `allow()` adds values to the handler; `deny()` sends an
immediate reply instead, private when wrapped in `ephemeral()`. `.and()` chains a check that reads
another guard's values.

Components and durable views need `state`: a store, or a function that creates one from `env`. The
HTTP guide shows both, and `docs/stores/durable-objects.mdx` has a store for Workers.

Return a string, `{ content, embeds, allowed_mentions }` or `ui.message()`. Mentions are disabled by
default. For slow operations set `defer: true`: Harmonia acknowledges immediately, runs the handler
via `ctx.waitUntil`, then edits the original reply. Text over 2,000 characters continues in
follow-ups with the same visibility, subject to Discord's follow-up limits. Immediate replies must
fit in one message and finish within three seconds. Keep deferred work within the host's background
lifetime (30 seconds after the response on Workers). Errors reach `onError({ error, command,
interactionId })` and a command's own `onError` can choose the reply; exception details stay out of
Discord replies.

## State stores

Implement `StateStore` to use any database, and check it with `verifyStateStore()` from
`harmonia.js/stores/testing`. The optional `compareAndSet()` saves a value only if nobody changed it
first. Durable views over HTTP need it.

`StateStore.take()` is an atomic destructive read. A successful take can still be lost if a remote
store executes it and the connection fails before delivering the response; it is an at-most-once
primitive, not a durable job claim.

The memory store prunes expired entries on access and during later writes, and coordinates only
within one JavaScript process. The Redis store uses native `GETDEL` and requires Redis 6.2+, Valkey,
or a compatible service. Its client shape directly matches Bun's `RedisClient` and positional
ioredis-style commands: lowercase `getdel()` and `set(key, value, "PX", milliseconds)`. Node-redis
and Upstash use different method or option shapes and need a thin adapter. Redis credentials need
`GET`, `SET`, `DEL`, and `GETDEL`. `compareAndSet()` also needs `EVAL`, and is only there when the
client has `eval()`.

The file store uses `node:sqlite` in Bun and Node 24.15 or newer. It opens and owns an independent
SQLite database configured with `createFileStore({ file: "./data/harmonia.sqlite" })`, creates its
schema, enables WAL mode, and consumes state with `DELETE ... RETURNING`. Call `close()` during
application shutdown. Expired rows remain hidden and are pruned during writes. The database must be
on a local filesystem that supports SQLite WAL sidecar files. Lock contention rejects immediately by
default; set `busyTimeoutMs` to opt into a synchronous lock wait that blocks the JavaScript thread.

The Memcached store accepts a normalized promise client exposing `gets`, `set`, `cas`, and `delete`.
CAS replaces a value with a short-lived consumed marker before deletion, so only one caller receives
it. `compareAndSet()` needs the client's optional `add()`. Memcached TTLs have one-second precision, values may be evicted, and lifetimes beyond 30 days use
absolute Unix timestamps as required by the Memcached protocol.
