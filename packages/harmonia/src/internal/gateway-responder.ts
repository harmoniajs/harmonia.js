import {
  MessageFlags,
  MessageFlagsBitField,
  type InteractionReplyOptions,
  type MessageComponentInteraction,
  type MessageFlagsResolvable,
  type RepliableInteraction,
} from "discord.js";
import { responseData, type ResponseValue, type WrappedResponse } from "../responses.js";

export interface ReplyPolicy {
  /** Edit the message that the component is on. By default, only after `deferUpdate()`. */
  readonly update?: boolean;
  readonly ephemeral?: boolean;
}

/** Tells Discord that a reply is coming, unless a guard already answered. */
export async function defer(interaction: RepliableInteraction, policy: ReplyPolicy) {
  if (interaction.deferred || interaction.replied) return;
  if (updates(interaction, policy)) await interaction.deferUpdate();
  else
    await interaction.deferReply({ flags: policy.ephemeral ? MessageFlags.Ephemeral : undefined });
}

/** Sends a message in whichever way the interaction still allows. */
export async function reply(
  interaction: RepliableInteraction,
  response: ResponseValue | WrappedResponse,
  policy: ReplyPolicy = {},
) {
  const { deferred, replied } = interaction;
  const data = responseData(response, policy.ephemeral);
  const hidden = has(data.flags, MessageFlags.Ephemeral);

  if (!deferred && !replied) {
    if (!hidden && updates(interaction, policy)) await interaction.update(edited(data));
    else await interaction.reply(data);
    return;
  }

  // After `deferUpdate()` this is null, and an edit changes the message that the component is on.
  const { ephemeral } = interaction;
  const fits = ephemeral === null ? !hidden && policy.update !== false : ephemeral || !hidden;
  if (deferred && fits) {
    await interaction.editReply(edited(data));
    return;
  }
  // Discord turns the first follow-up into an edit of a public deferral.
  if (deferred && !replied && ephemeral === false)
    await interaction.editReply({ content: "Responded privately." });
  await interaction.followUp(data);
}

/** Ends an interaction with nothing left to send. A component's message can stay as it is. */
export async function finish(interaction: RepliableInteraction) {
  if (interaction.replied) return;
  const hasMessage =
    interaction.isMessageComponent() ||
    (interaction.isModalSubmit() && interaction.isFromMessage());
  // A deferred reply shows "thinking..." until it's sent.
  if (!hasMessage || interaction.ephemeral !== null)
    throw new Error("Return a reply, a modal or a view");
  if (!interaction.deferred) await interaction.deferUpdate();
}

function updates(
  interaction: RepliableInteraction,
  { update }: ReplyPolicy,
): interaction is Extract<RepliableInteraction, MessageComponentInteraction> {
  return !!update && interaction.isMessageComponent();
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
