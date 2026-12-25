import type { Client, MessageCreateOptions } from "discord.js";
import { responseData, type ResponseValue } from "../responses.js";
import { sentMessage, type MessageTarget } from "../sent-message.js";
import { edited } from "./gateway-responder.js";
import { splitContent } from "./split-content.js";
import { isPrimitive } from "./values.js";

/** Sends a message without an interaction. Text over 2,000 characters continues in more messages. */
export async function sendMessage(
  client: Client,
  channelId: string,
  message: string | MessageCreateOptions,
) {
  const channel = await findChannel(client, channelId);
  const data = isPrimitive(message, "string") ? { content: message } : message;
  const { allowedMentions = { parse: [] } } = data;
  const [content, ...rest] = splitContent(data.content);
  const { id } = await channel.send({ ...data, content, allowedMentions });
  for (const content of rest) await channel.send({ content, allowedMentions });
  return sentMessage({ channelId, messageId: id });
}

/** Edits a message without an interaction. */
export async function editMessage(
  client: Client,
  { channelId, messageId }: MessageTarget,
  response: ResponseValue,
) {
  const channel = await findChannel(client, channelId);
  await channel.messages.edit(messageId, edited(responseData(response)));
}

/** Finds a channel, even if its server is on another shard. */
async function findChannel(client: Client, id: string) {
  const channel = await client.channels.fetch(id, { allowUnknownGuild: true });
  if (!channel?.isSendable()) throw new Error(`Channel ${id} can't have messages`);
  return channel;
}
