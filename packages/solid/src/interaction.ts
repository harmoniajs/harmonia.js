import { MessageFlags, type MessageComponentInteraction } from "discord.js";
import type { RenderAction } from "./serialize.js";

const kinds = new Map([
  ["StringSelect", 3],
  ["UserSelect", 5],
  ["RoleSelect", 6],
  ["MentionableSelect", 7],
  ["ChannelSelect", 8],
  ["Button", 2],
]);

export function accepts(action: RenderAction, interaction: MessageComponentInteraction): boolean {
  if (action.disabled || kinds.get(action.kind) !== interaction.componentType) return false;
  const values = interaction.isAnySelectMenu() ? interaction.values : [];
  if (
    action.minValues !== undefined &&
    (values.length < action.minValues || values.length > (action.maxValues ?? 25))
  )
    return false;
  return !action.values || values.every((value) => action.values?.includes(value));
}

export async function notify(
  interaction: MessageComponentInteraction,
  content: string,
): Promise<void> {
  const payload = { content, flags: MessageFlags.Ephemeral } as const;
  if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
  else await interaction.reply(payload);
}
