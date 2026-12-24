import { Client, Events, GatewayIntentBits } from "discord.js";
import { app } from "./app";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once(Events.ClientReady, ({ user }) => console.log(`${user.tag} is online`));

await app.attach(client);
await client.login(process.env.DISCORD_TOKEN);
