import {
  ComponentType,
  MessageFlags,
  type APIMessageTopLevelComponent,
} from "discord-api-types/v10";
import type { Client, InteractionEditReplyOptions, MessageComponentInteraction } from "discord.js";
import type { ViewMountContext } from "harmonia.js";
import type { MessagePayload } from "./serialize.js";
import type { Target } from "./record.js";
import type { Action } from "./node.js";

export function parseCustomId(value: string) {
  const match = /^hv:([a-f0-9]{32}):(\d+):(\d+)$/.exec(value);
  if (!match) return;
  return { id: match[1]!, revision: Number(match[2]), index: Number(match[3]) };
}

export function accepts(action: Action, interaction: MessageComponentInteraction): boolean {
  if (action.disabled || interaction.componentType !== action.componentType) return false;
  if (!interaction.isAnySelectMenu()) return true;
  const { values } = interaction;
  if (values.length < (action.minValues ?? 1) || values.length > (action.maxValues ?? 1))
    return false;
  if (new Set(values).size !== values.length) return false;
  return !action.values || values.every((value) => action.values?.includes(value));
}

export function disableControls(components: readonly APIMessageTopLevelComponent[]) {
  return components.map(disable);
}

function disable<T extends APIMessageTopLevelComponent>(component: T): T {
  switch (component.type) {
    case ComponentType.Container:
      return { ...component, components: component.components.map(disable) };
    case ComponentType.ActionRow:
      return {
        ...component,
        components: component.components.map((control) => ({ ...control, disabled: true })),
      };
    case ComponentType.Section:
      if (component.accessory.type === ComponentType.Button)
        return { ...component, accessory: { ...component.accessory, disabled: true } };
  }
  return component;
}

export async function messageAt(client: Client, target: Target) {
  const channel = await client.channels.fetch(target.channelId);
  if (!channel?.isTextBased() || !("messages" in channel))
    throw new Error("View channel is unavailable");
  return channel.messages.fetch(target.messageId);
}

export function isPrivate({ interaction, ephemeral, update }: ViewMountContext): boolean {
  if (ephemeral || interaction.ephemeral) return true;
  return (
    !!update &&
    interaction.isMessageComponent() &&
    interaction.message.flags.has(MessageFlags.Ephemeral)
  );
}

export async function edit(client: Client, target: Target, payload: MessagePayload) {
  const message = await messageAt(client, target);
  await message.edit(payload);
}

export function disabledMessage(payload: MessagePayload): MessagePayload {
  return { ...payload, files: undefined, components: disableControls(payload.components) };
}

export async function send(context: ViewMountContext, payload: MessagePayload): Promise<Target> {
  const { interaction, ephemeral, update } = context;
  if (interaction.replied) throw new Error("Interaction already replied");
  if (ephemeral && interaction.deferred && !interaction.ephemeral)
    throw new Error("Cannot mount a private view on a public deferral");
  if (update && !ephemeral && interaction.isMessageComponent()) {
    const edit = { ...payload, content: null, embeds: [] };
    if (interaction.deferred) await interaction.editReply(edit);
    else await interaction.update(edit);
    return { channelId: interaction.channelId, messageId: interaction.message.id };
  }
  if (interaction.deferred) {
    const message = await interaction.editReply(payload);
    return { channelId: message.channelId, messageId: message.id };
  }
  const result = await interaction.reply({
    ...payload,
    flags: ephemeral ? payload.flags | MessageFlags.Ephemeral : payload.flags,
    withResponse: true,
  });
  const message = result?.resource?.message ?? (await interaction.fetchReply());
  return { channelId: message.channelId, messageId: message.id };
}

export const unavailable = "This interaction is no longer available.";

// Start the clock before loading a saved view or waiting for the preceding action.
export function acknowledge(interaction: MessageComponentInteraction) {
  let deferred: Promise<Error | void> | undefined;
  const delay = Math.max(0, interaction.createdTimestamp + 2500 - Date.now());
  const timer = setTimeout(() => {
    deferred = interaction.deferUpdate().then(
      () => {},
      (cause) => new Error("Could not defer view update", { cause }),
    );
  }, delay);
  async function ready() {
    clearTimeout(timer);
    const error = await deferred;
    if (error) throw error;
    return interaction.deferred || interaction.replied;
  }
  return {
    interaction,
    async update(payload: InteractionEditReplyOptions) {
      if (await ready()) await interaction.editReply(payload);
      else await interaction.update(payload);
    },
    async tell(content: string) {
      const message = { content, flags: MessageFlags.Ephemeral } as const;
      if (await ready()) await interaction.followUp(message);
      else await interaction.reply(message);
    },
  };
}

export type Click = ReturnType<typeof acknowledge>;
