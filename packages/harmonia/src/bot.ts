import type { MessageCreateOptions, MessageEditOptions } from "discord.js";
import type { Api } from "./api.js";
import type { BotActions } from "./bot-actions.js";

/** Sends and changes messages anywhere in Discord, with text or anything that Discord.js can send. */
export interface Bot extends BotActions<
  string | MessageCreateOptions,
  string | MessageEditOptions
> {}

/** What every handler, guard and task receives to reach Discord. */
export interface BotContext {
  /** Sends and changes messages anywhere in Discord. */
  bot: Bot;
  /** Discord's API, with a method for every request. */
  api: Api;
}
