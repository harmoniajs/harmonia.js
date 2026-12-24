import type { APIInteractionDataResolvedChannel, Attachment, Channel, User } from "discord.js";
import type { MentionableSelectValue, RoleSelectValue } from "./components.js";
import {
  createFieldFactory,
  type FieldDescriptor as Descriptor,
  type FieldFactory,
} from "./field-descriptor.js";

export type {
  BaseFieldConfig,
  ChannelFieldConfig,
  CheckboxFieldConfig,
  ColorFieldConfig,
  FieldChoice,
  FieldChoices,
  FieldLimits,
  FileFieldConfig,
  InferFields,
  SelectFieldConfig,
  TextFieldConfig,
} from "./field-descriptor.js";

/** The Discord.js values of fields that Discord sends as IDs. */
export interface GatewayFieldValues {
  user: User;
  role: RoleSelectValue;
  channel: Channel | APIInteractionDataResolvedChannel;
  mentionable: MentionableSelectValue;
  attachment: Attachment;
}

/**
 * A modal field. Create one with {@link field}.
 *
 * @typeParam Value - What the handler receives.
 */
export type FieldDescriptor<Value> = Descriptor<Value, GatewayFieldValues>;

/** A modal's fields by handler key. */
export type FieldMap = Record<string, FieldDescriptor<any>>;

/**
 * Defines a modal's fields. They're required unless you call `.optional()`.
 *
 * @example
 * ```ts
 * fields: {
 *   player: field.user("Who?"),
 *   reason: field.select("Why?", { options: ["Spam", "Cheating"] }),
 *   details: field.paragraph("What happened?").optional(),
 * }
 * ```
 */
export const field: FieldFactory<GatewayFieldValues> = createFieldFactory();
