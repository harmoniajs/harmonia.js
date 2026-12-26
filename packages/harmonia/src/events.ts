import type { ClientEvents } from "discord.js";
import type { BotContext } from "./bot.js";
import type { Log } from "./logger.js";

/** The name of a Discord.js event, such as `guildMemberAdd`. */
export type EventType = keyof ClientEvents;

/** What an event's `run` receives before Discord.js's own arguments. */
export interface EventContext extends BotContext {
  /** Logs under the module's name, or the event's if the module has none. */
  log: Log;
}

/** A handler for one type of event. */
export interface EventDefinition<Type extends EventType = EventType> {
  /** The event, from Discord.js's `Events`. */
  readonly type: Type;
  /**
   * Handles the event. If it throws, the error is logged.
   *
   * @param context - What every handler gets to reach Discord.
   * @param args - What Discord.js passes to `client.on()`.
   */
  run(context: EventContext, ...args: ClientEvents[Type]): void | Promise<unknown>;
}

/**
 * Handles a Discord.js event. Register it in a module's `events`.
 *
 * @param definition - The event, and what to do when it happens.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const welcome = event({
 *   type: Events.GuildMemberAdd,
 *   run: ({ bot }, member) => bot.send(lobby, `Welcome, ${member}!`),
 * });
 * ```
 */
export function event<Type extends EventType>(
  definition: EventDefinition<Type>,
): EventDefinition<Type> {
  return definition;
}
