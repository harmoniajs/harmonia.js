import type { Client, ClientEvents, GatewayIntentsString } from "discord.js";
import type { BotContext } from "../bot.js";
import type { EventType } from "../events.js";
import { createLog, type LoggerFactory } from "../logger.js";
import type { HarmoniaModule } from "../modules.js";
import type { createRunning } from "./running.js";

/**
 * The events that Discord only sends to bots with an intent.
 * https://docs.discord.com/developers/events/gateway#list-of-intents
 */
const intents: Partial<Record<GatewayIntentsString, readonly EventType[]>> = {
  Guilds: [
    "guildCreate",
    "guildUpdate",
    "guildDelete",
    "guildAvailable",
    "guildUnavailable",
    "roleCreate",
    "roleUpdate",
    "roleDelete",
    "channelCreate",
    "channelUpdate",
    "channelDelete",
    "channelPinsUpdate",
    "threadCreate",
    "threadUpdate",
    "threadDelete",
    "threadListSync",
    "threadMemberUpdate",
    "threadMembersUpdate",
    "stageInstanceCreate",
    "stageInstanceUpdate",
    "stageInstanceDelete",
  ],
  GuildMembers: ["guildMemberAdd", "guildMemberUpdate", "guildMemberRemove"],
  GuildModeration: ["guildAuditLogEntryCreate", "guildBanAdd", "guildBanRemove"],
  GuildExpressions: [
    "emojiCreate",
    "emojiUpdate",
    "emojiDelete",
    "stickerCreate",
    "stickerUpdate",
    "stickerDelete",
    "guildSoundboardSoundCreate",
    "guildSoundboardSoundUpdate",
    "guildSoundboardSoundDelete",
    "guildSoundboardSoundsUpdate",
  ],
  GuildIntegrations: ["guildIntegrationsUpdate"],
  GuildWebhooks: ["webhooksUpdate"],
  GuildInvites: ["inviteCreate", "inviteDelete"],
  GuildVoiceStates: ["voiceStateUpdate", "voiceChannelEffectSend"],
  GuildPresences: ["presenceUpdate"],
  GuildMessages: ["messageCreate", "messageUpdate", "messageDelete", "messageDeleteBulk"],
  GuildMessageReactions: [
    "messageReactionAdd",
    "messageReactionRemove",
    "messageReactionRemoveAll",
    "messageReactionRemoveEmoji",
  ],
  GuildMessageTyping: ["typingStart"],
  DirectMessages: ["messageCreate", "messageUpdate", "messageDelete", "channelPinsUpdate"],
  DirectMessageReactions: [
    "messageReactionAdd",
    "messageReactionRemove",
    "messageReactionRemoveAll",
    "messageReactionRemoveEmoji",
  ],
  DirectMessageTyping: ["typingStart"],
  GuildScheduledEvents: [
    "guildScheduledEventCreate",
    "guildScheduledEventUpdate",
    "guildScheduledEventDelete",
    "guildScheduledEventUserAdd",
    "guildScheduledEventUserRemove",
  ],
  AutoModerationConfiguration: [
    "autoModerationRuleCreate",
    "autoModerationRuleUpdate",
    "autoModerationRuleDelete",
  ],
  AutoModerationExecution: ["autoModerationActionExecution"],
  GuildMessagePolls: ["messagePollVoteAdd", "messagePollVoteRemove"],
  DirectMessagePolls: ["messagePollVoteAdd", "messagePollVoteRemove"],
};

/** Finds the intents for an event. Any one of them is enough. */
const intentsFor = (type: EventType) =>
  (Object.keys(intents) as GatewayIntentsString[]).filter((name) => intents[name]?.includes(type));

/**
 * Runs the modules' event handlers.
 *
 * @returns A function that stops listening.
 */
export function listen(
  client: Client,
  modules: readonly HarmoniaModule[],
  context: BotContext,
  logger: LoggerFactory,
  running: ReturnType<typeof createRunning>,
) {
  const stops = modules.flatMap(({ name, events = [] }) =>
    events.map((definition) => {
      const { type } = definition;
      const log = createLog(logger(name ?? type), { handler: type });
      const needed = intentsFor(type);
      // Without this, the handler would just never run.
      if (needed.length && !client.options.intents.any(needed))
        log.warn(`${type} needs the ${needed.join(" or ")} intent`);

      async function run(...args: ClientEvents[EventType]) {
        try {
          await definition.run({ ...context, log }, ...args);
        } catch (error) {
          log.error({ error }, "event failed");
        }
      }
      const listener = (...args: ClientEvents[EventType]) => {
        const task = run(...args);
        running.add(task);
        // Discord.js ignores it, but `testBot()` waits for it.
        return task;
      };
      client.on(type, listener);
      return () => client.off(type, listener);
    }),
  );
  return () => {
    for (const stop of stops) stop();
  };
}
