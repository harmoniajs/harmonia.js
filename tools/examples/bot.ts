import { Client, GatewayIntentBits } from "discord.js";

import { app } from "./app.ts";

export const client = new Client({ intents: [GatewayIntentBits.Guilds] });
export const detach = await app.attach(client);
