import type { HttpConfig } from "../http.js";
import type { BotContext } from "../http-bot.js";
import type { HttpEnv } from "../http-handlers.js";
import { createApi } from "./create-api.js";
import { createBot } from "./create-bot.js";
import { outgoing } from "./discord-request.js";
import { createRest } from "./http-rest.js";

/** Creates what every handler receives to reach Discord. */
export function createContext(config: HttpConfig, env: HttpEnv): BotContext {
  const api = createApi(createRest(config, env));
  return { api, bot: createBot(api, outgoing) };
}
