import {
  MessageFlags,
  MessageFlagsBitField,
  type Client,
  type InteractionReplyOptions,
  type MessageComponentInteraction,
  type MessageFlagsResolvable,
  type ModalMessageModalSubmitInteraction,
  type RepliableInteraction,
} from "discord.js";
import { responseData, type ResponseValue, type WrappedResponse } from "../responses.js";
import { sentMessage, type MessageTarget } from "../sent-message.js";
import { isShown, type IdlePage } from "./idle-pages.js";
import { isDeleted } from "./rejection.js";
import { splitContent, tooLong } from "./split-content.js";

/** An interaction from a component of a message, or from a modal that one opened. */
export type MessageInteraction =
  | Extract<RepliableInteraction, MessageComponentInteraction>
  | ModalMessageModalSubmitInteraction;

export interface ReplyPolicy {
  /** Edit the message that the interaction came from. By default, only after `deferUpdate()`. */
  readonly update?: boolean;
  readonly ephemeral?: boolean;
}

export const privately: ReplyPolicy = { ephemeral: true, update: false };

/** Tells Discord that a reply is coming, unless a guard already answered. */
export async function defer(interaction: RepliableInteraction, policy: ReplyPolicy) {
  if (interaction.deferred || interaction.replied) return;
  if (updates(interaction, policy)) await interaction.deferUpdate();
  else
    await interaction.deferReply({ flags: policy.ephemeral ? MessageFlags.Ephemeral : undefined });
}

/**
 * Sends a reply in whichever way the interaction still allows.
 *
 * @returns The message, or `undefined` for a first response, which Discord.js has to fetch.
 */
export async function reply(
  interaction: RepliableInteraction,
  response: ResponseValue | WrappedResponse,
  policy: ReplyPolicy = {},
) {
  const { deferred, replied } = interaction;
  const data = responseData(response, policy.ephemeral);
  const hidden = has(data.flags, MessageFlags.Ephemeral);
  const [content, ...rest] = splitContent(data.content);

  if (!deferred && !replied) {
    if (rest.length) throw new RangeError(tooLong);
    if (!hidden && updates(interaction, policy)) await interaction.update(edited(data));
    else await interaction.reply(data);
    return undefined;
  }

  // After `deferUpdate()` this is null, and an edit changes the message that the component is on.
  const { ephemeral } = interaction;
  const fits = ephemeral === null ? !hidden && policy.update !== false : ephemeral || !hidden;
  const first = { ...data, content };
  let isPrivate = hidden;
  let message;
  if (deferred && fits) {
    message = await interaction.editReply(edited(first));
    isPrivate = ephemeral ?? isOnPrivateMessage(interaction);
  } else {
    // A message can't become private, so this replaces the one that says "thinking...".
    if (deferred && !replied && ephemeral === false) {
      await interaction.deleteReply();
      // Discord.js would still try to edit it if the follow-up fails.
      interaction.replied = true;
    }
    message = await interaction.followUp(first);
  }

  // The rest is as private as the message it continues.
  const { allowedMentions } = data;
  const flags = isPrivate ? MessageFlags.Ephemeral : undefined;
  for (const content of rest) await interaction.followUp({ content, allowedMentions, flags });
  return message;
}

/** Sends a reply, and finds out where it is. */
export async function sendReply(
  interaction: RepliableInteraction,
  response: ResponseValue | WrappedResponse,
  policy: ReplyPolicy,
) {
  const message = await reply(interaction, response, policy);
  const { channelId, id } = message ?? (await interaction.fetchReply());
  return sentMessage({ channelId, messageId: id });
}

/** Edits a message without an interaction. */
export async function editMessage(
  client: Client,
  { channelId, messageId }: MessageTarget,
  response: ResponseValue,
) {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !("messages" in channel))
    throw new Error("The message's channel is unavailable");
  await channel.messages.edit(messageId, edited(responseData(response)));
}

/** Ends an interaction with nothing left to send. A component's message can stay as it is. */
export async function finish(interaction: RepliableInteraction) {
  if (interaction.replied) return;
  // A deferred reply shows "thinking..." until it's sent.
  if (!hasMessage(interaction) || interaction.ephemeral !== null)
    throw new Error("Return a reply, a modal or a view");
  if (!interaction.deferred) await interaction.deferUpdate();
}

/** Greys out a page's buttons, if the interaction's message still has them. */
export async function endPage({ webhook }: RepliableInteraction, page: IdlePage) {
  try {
    const { components, flags } = await webhook.fetchMessage("@original");
    if (!isShown(page, components)) return;
    await webhook.editMessage("@original", {
      components: page.components,
      flags: flags.bitfield & MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    if (!isDeleted(error)) throw error;
  }
}

/** Whether a reply edits the message that the interaction came from. */
export function updates(
  interaction: RepliableInteraction,
  { update }: ReplyPolicy,
): interaction is MessageInteraction {
  return !!update && hasMessage(interaction);
}

function hasMessage(interaction: RepliableInteraction): interaction is MessageInteraction {
  return (
    interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())
  );
}

function isOnPrivateMessage(interaction: RepliableInteraction) {
  return "message" in interaction && !!interaction.message?.flags.has(MessageFlags.Ephemeral);
}

/** The parts of a reply that an edit accepts. */
function edited(data: InteractionReplyOptions) {
  const { allowedMentions, files, components, poll } = data;
  const flags = data.flags && bits(data.flags) & editable;
  // Discord rejects an edit that switches a message to Components V2 without clearing these:
  // https://docs.discord.com/developers/resources/message#edit-message
  const body = has(data.flags, MessageFlags.IsComponentsV2)
    ? { content: null, embeds: [] }
    : { content: data.content, embeds: data.embeds };
  return { ...body, allowedMentions, files, components, poll, flags };
}

type Flags = InteractionReplyOptions["flags"];

const editable = MessageFlags.SuppressEmbeds | MessageFlags.IsComponentsV2;

function bits(flags: Flags): number {
  return MessageFlagsBitField.resolve((flags ?? 0) as MessageFlagsResolvable);
}

function has(flags: Flags, flag: MessageFlags) {
  return (bits(flags) & flag) !== 0;
}
