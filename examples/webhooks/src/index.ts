import { createHandler, event, Events } from "harmonia.js/http";

export const authorized = event({
  type: Events.ApplicationAuthorized,
  run({ data, log }) {
    const where = data.guild?.name ?? "their account";
    log.info(`${data.user.username} added the app to ${where}.`);
  },
});

export const deauthorized = event({
  type: Events.ApplicationDeauthorized,
  run({ data, log }) {
    log.info(`${data.user.username} removed the app.`);
  },
});

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  events: [authorized, deauthorized],
});
