import { deployCommands } from "harmonia.js/deployment";
import { app } from "./app";

await deployCommands({
  app,
  applicationId: process.env.DISCORD_APPLICATION_ID!,
  token: process.env.DISCORD_TOKEN!,
  scope: { guildId: process.env.DISCORD_GUILD_ID! },
});
console.log("Published the commands");
