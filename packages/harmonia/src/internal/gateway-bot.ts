import {
  MessagePayload,
  type Client,
  type MessageCreateOptions,
  type MessageEditOptions,
  type MessageTarget,
} from "discord.js";
import type { BotContext } from "../bot.js";
import { createApi } from "./create-api.js";
import { createBot, type BotMessage } from "./create-bot.js";
import { everyone, saveDrafts, type DraftContext } from "./drafts.js";
import type { GatewayViews } from "./gateway-views.js";
import { isPrimitive } from "./values.js";

type Message = string | MessageCreateOptions | MessageEditOptions;

/** Creates what every handler receives to reach Discord. */
export function createContext(
  client: Client,
  { mount }: GatewayViews,
  context: DraftContext,
): BotContext {
  const drafts = { ...context, owner: everyone };
  const api = createApi(client.rest, drafts);
  const bot = createBot({
    api,
    // Discord.js converts components as well, so they need their IDs before that.
    read: async (message: Message) => readMessage(client, await saveDrafts(message, drafts)),
    mount,
  });
  return { api, bot };
}

/** Converts a message to Discord's format like Discord.js does. */
export async function readMessage(client: Client, message: Message): Promise<BotMessage> {
  const options = isPrimitive(message, "string") ? { content: message } : message;
  const allowedMentions = options.allowedMentions ?? { parse: [] };
  const payload = MessagePayload.create(anywhere(client), { ...options, allowedMentions });
  const { body, files } = await payload.resolveBody().resolveFiles();
  return { data: body, files } as BotMessage;
}

/** Stands in for a channel, with all that Discord.js needs to know about one. */
function anywhere(client: Client) {
  const resolveId = (message: string | { id: string }) =>
    isPrimitive(message, "string") ? message : message.id;
  return { client, messages: { resolveId } } as unknown as MessageTarget;
}
