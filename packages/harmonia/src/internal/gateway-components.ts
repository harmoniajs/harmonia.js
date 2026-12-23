import {
  GuildMember,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import type { AnyComponentDefinition } from "../components.js";
import type { FieldMap } from "../fields.js";
import { parseSelectValues } from "./component-state.js";

type Read = () => object | Promise<object>;

/**
 * Finds how to read what a component's handler receives besides its state.
 *
 * @returns Nothing if the interaction is from another kind of component.
 */
export function readerFor(
  definition: AnyComponentDefinition,
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
): Read | undefined {
  const { componentKind: kind } = definition;
  if (kind === "button" && interaction.isButton()) return () => ({});
  if (kind === "modal" && interaction.isModalSubmit())
    return () => {
      const definitions: FieldMap = definition.fields;
      const fields = Object.entries(definitions).map(([name, field]) => [
        name,
        field.extract(interaction, name),
      ]);
      return { fields: Object.fromEntries(fields) };
    };
  if (kind === "string-select" && interaction.isStringSelectMenu())
    return async () => ({ values: await parseSelectValues(definition.value, interaction.values) });
  if (kind === "user-select" && interaction.isUserSelectMenu())
    return () => {
      const { values, members, users } = interaction;
      return { values: resolve(values, "user", (id) => cached(members.get(id)) ?? users.get(id)) };
    };
  if (kind === "role-select" && interaction.isRoleSelectMenu())
    return () => ({
      values: resolve(interaction.values, "role", (id) => interaction.roles.get(id)),
    });
  if (kind === "channel-select" && interaction.isChannelSelectMenu())
    return () => ({
      values: resolve(interaction.values, "channel", (id) => interaction.channels.get(id)),
    });
  if (kind === "mentionable-select" && interaction.isMentionableSelectMenu())
    return () => {
      const { values, members, users, roles } = interaction;
      return {
        values: resolve(
          values,
          "mentionable",
          (id) => cached(members.get(id)) ?? users.get(id) ?? roles.get(id),
        ),
      };
    };
  return undefined;
}

/** A member is only a Discord.js object if the bot is in the server. */
function cached(member: unknown) {
  return member instanceof GuildMember ? member : undefined;
}

function resolve<Value>(
  ids: readonly string[],
  kind: string,
  find: (id: string) => Value | undefined,
) {
  return ids.map((id) => {
    const value = find(id);
    if (value === undefined) throw new Error(`Discord did not resolve ${kind} ${id}`);
    return value;
  });
}
