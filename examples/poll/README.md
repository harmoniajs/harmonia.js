# Poll

`/poll` opens a form, then posts your question with a button for each choice. Everyone has one vote and can change it. A poll lasts for a week, even if the bot restarts.

| File                                   | What's in it                       |
| -------------------------------------- | ---------------------------------- |
| [`src/poll.tsx`](src/poll.tsx)         | The command, the form and the poll |
| [`src/app.ts`](src/app.ts)             | The app, and where polls are saved |
| [`src/bot.ts`](src/bot.ts)             | Starts the bot                     |
| [`src/deploy.ts`](src/deploy.ts)       | Publishes `/poll` to your server   |
| [`src/poll.test.ts`](src/poll.test.ts) | Votes without Discord              |
| [`bunfig.toml`](bunfig.toml)           | Lets Bun run JSX                   |

[How to run it](../README.md#run-one)
