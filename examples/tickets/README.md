# Tickets

`/tickets` posts a message with a button. Clicking it opens a form, and the form starts a private thread between that person and your team. The buttons never expire, even if the bot restarts.

| File                                         | What's in it                              |
| -------------------------------------------- | ----------------------------------------- |
| [`src/tickets.ts`](src/tickets.ts)           | The command, the form and the buttons     |
| [`src/app.ts`](src/app.ts)                   | The app, and where buttons are saved      |
| [`src/bot.ts`](src/bot.ts)                   | Starts the bot                            |
| [`src/deploy.ts`](src/deploy.ts)             | Publishes `/tickets` to your server       |
| [`src/tickets.test.ts`](src/tickets.test.ts) | Opens and closes a ticket without Discord |

The bot needs these permissions in the channel:

- View Channel
- Create Private Threads
- Send Messages in Threads
- Manage Threads, to lock closed tickets
- Mention Everyone, to ping your team's role

[How to run it](../README.md#run-one)
