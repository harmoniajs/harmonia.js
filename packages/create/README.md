# create-harmonia.js

Starts a Discord bot with [Harmonia](https://harmonia.js.org), the TypeScript framework for Discord bots:

```sh
bun create harmonia.js my-bot
```

You get a small bot that already works, with:

- `/roll`, a command with an option
- a button that remembers its data after a restart, saved in SQLite
- a test that runs without Discord
- a script that publishes your commands

You need [Bun](https://bun.sh) 1.5 or later. Fill in `.env` with your bot's token, and the bot's README has the rest.
