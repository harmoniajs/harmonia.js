import type { Api } from "./api.js";
import type { BotActions } from "./bot-actions.js";
import type { HttpReply } from "./http-replies.js";

/** Sends and changes messages anywhere in Discord. It needs the `token` in `createHandler()`. */
export interface Bot extends BotActions<HttpReply> {}

/** What every handler, guard and task receives to reach Discord. */
export interface BotContext {
  /** Sends and changes messages anywhere in Discord. It needs the `token` in `createHandler()`. */
  bot: Bot;
  /** Discord's API, with a method for every request. It needs the `token` in `createHandler()`. */
  api: Api;
}
