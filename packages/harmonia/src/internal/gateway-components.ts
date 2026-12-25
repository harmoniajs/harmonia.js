import {
  GuildMember,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import type { AnyComponentDefinition } from "../components.js";
import { readFields, type SubmittedModal } from "../field-descriptor.js";
import type { GatewayFieldValues } from "../fields.js";
import type { ModalForm } from "../modal-form.js";
import { parseSelectValues } from "./component-state.js";
import { pageField, readPageId } from "./pages.js";

type Read = () => object | Promise<object>;

/**
 * Finds how to read what a component's handler receives besides its state.
 *
 * @param shared - Whether everyone can use the component.
 * @returns Nothing if the interaction is from another kind of component.
 */
export function readerFor(
  definition: AnyComponentDefinition,
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
  shared: boolean,
): Read | undefined {
  const { componentKind: kind } = definition;
  if (kind === "button" && interaction.isButton()) return () => ({});
  if (kind === "button" && definition.modal && interaction.isModalSubmit())
    return fieldsReader(definition.modal, interaction);
  if (kind === "pages" && (interaction.isButton() || interaction.isModalSubmit())) {
    const typed = interaction.isModalSubmit()
      ? interaction.fields.getTextInputValue(pageField)
      : undefined;
    return () => ({ ...readPageId(interaction.customId), shared, typed });
  }
  if (kind === "modal" && interaction.isModalSubmit()) return fieldsReader(definition, interaction);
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

/** Creates a function that reads what the user entered in a modal. */
export const fieldsReader =
  ({ fields }: Pick<ModalForm, "fields">, interaction: ModalSubmitInteraction) =>
  () => ({ fields: readFields(fields, submittedModal(interaction)) });

export function submittedModal({
  fields,
}: ModalSubmitInteraction): SubmittedModal<GatewayFieldValues> {
  const { members, users, roles, channels, attachments } = fields.resolved ?? {};
  return {
    component: (id) => fields.fields.get(id),
    find: {
      user: (id) => users?.get(id),
      role: (id) => roles?.get(id),
      channel: (id) => channels?.get(id),
      mentionable: (id) => cached(members?.get(id)) ?? users?.get(id) ?? roles?.get(id),
      attachment: (id) => attachments?.get(id),
    },
  };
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
