import {
  MessageFlags,
  type Client,
  type MessageComponentInteraction,
  type RepliableInteraction,
} from "discord.js";
import type { ViewClick, ViewMessage, ViewMount, ViewTarget } from "../integrations.js";

interface ReplyPolicy {
  ephemeral?: boolean;
  update?: boolean;
}

export function gatewayMount(interaction: RepliableInteraction, policy: ReplyPolicy): ViewMount {
  const source =
    policy.update && !policy.ephemeral && interaction.isMessageComponent()
      ? interaction
      : undefined;
  return {
    userId: interaction.user.id,
    createdAt: interaction.createdTimestamp,
    ephemeral:
      !!policy.ephemeral ||
      !!interaction.ephemeral ||
      !!source?.message.flags.has(MessageFlags.Ephemeral),
    send(message) {
      if (interaction.replied) throw new Error("Interaction already replied");
      return source ? update(source, message) : reply(interaction, message, !!policy.ephemeral);
    },
    async edit(message) {
      await interaction.editReply(message);
    },
  };
}

async function update(
  interaction: MessageComponentInteraction,
  message: ViewMessage,
): Promise<ViewTarget> {
  const payload = { ...message, content: null, embeds: [] };
  if (interaction.deferred) await interaction.editReply(payload);
  else await interaction.update(payload);
  return { channelId: interaction.channelId, messageId: interaction.message.id };
}

async function reply(
  interaction: RepliableInteraction,
  message: ViewMessage,
  ephemeral: boolean,
): Promise<ViewTarget> {
  if (interaction.deferred) {
    if (ephemeral && !interaction.ephemeral)
      throw new Error("Cannot mount a private view on a public deferral");
    const { channelId, id } = await interaction.editReply(message);
    return { channelId, messageId: id };
  }
  const result = await interaction.reply({
    ...message,
    flags: ephemeral ? message.flags | MessageFlags.Ephemeral : message.flags,
    withResponse: true,
  });
  const { channelId, id } = result?.resource?.message ?? (await interaction.fetchReply());
  return { channelId, messageId: id };
}

/** Defers the update if loading the view or an earlier click takes too long. */
export function gatewayClick(interaction: MessageComponentInteraction): ViewClick {
  let deferral: Promise<Error | void> | undefined;
  const timer = setTimeout(
    () => {
      deferral = interaction.deferUpdate().then(
        () => {},
        (cause) => new Error("Could not defer the view update", { cause }),
      );
    },
    Math.max(0, interaction.createdTimestamp + 2500 - Date.now()),
  );
  async function acknowledged() {
    clearTimeout(timer);
    const error = await deferral;
    if (error) throw error;
    return interaction.deferred || interaction.replied;
  }
  return {
    interaction,
    customId: interaction.customId,
    componentType: interaction.componentType,
    userId: interaction.user.id,
    channelId: interaction.channelId,
    messageId: interaction.message.id,
    values: interaction.isAnySelectMenu() ? interaction.values : [],
    async update(message) {
      if (await acknowledged()) await interaction.editReply(message);
      else await interaction.update(message);
    },
    async tell(content) {
      const message = { content, flags: MessageFlags.Ephemeral } as const;
      if (await acknowledged()) await interaction.followUp(message);
      else await interaction.reply(message);
    },
  };
}

export async function editMessage(client: Client, target: ViewTarget, message: ViewMessage) {
  const channel = await client.channels.fetch(target.channelId);
  if (!channel?.isTextBased() || !("messages" in channel))
    throw new Error("The view's channel is unavailable");
  await channel.messages.edit(target.messageId, message);
}
