import type { DiscordApi } from "./internal/discord-api.js";
import type { Rest } from "./rest.js";

/**
 * Discord's API, with a method for every request. They take IDs and return Discord's own data.
 *
 * @example
 * ```ts
 * await api.guilds.addRoleToMember(guildId, userId, roleId, { reason: "Bought VIP" });
 * await api.channels.addMessageReaction(channelId, messageId, "🎉");
 * ```
 */
export interface Api extends DiscordApi {
  /** Sends any request, for what doesn't have a method yet. */
  readonly rest: Rest;
}

/** What every handler, guard and task receives to reach Discord. */
export interface ApiContext {
  /** Discord's API, with a method for every request. */
  api: Api;
}
