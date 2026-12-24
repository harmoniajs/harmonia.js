import {
  ButtonStyle,
  ComponentType,
  type APIButtonComponentWithCustomId,
  type APIChannelSelectComponent,
  type APIMentionableSelectComponent,
  type APIModalInteractionResponseCallbackData,
  type APIRoleSelectComponent,
  type APIStringSelectComponent,
  type APIUserSelectComponent,
  type ChannelType,
} from "discord-api-types/v10";
import type {
  ButtonMakeOptions,
  ButtonStyleName,
  ModalContent,
  SelectMakeOptions,
  StringSelectChoice,
} from "../component-settings.js";
import type { FieldDescriptor } from "../field-descriptor.js";

export function modalPayload(
  customId: string,
  { title, content, fields }: ModalContent & { fields: Record<string, FieldDescriptor<any, any>> },
): APIModalInteractionResponseCallbackData {
  const labels = Object.entries(fields).map(([key, field]) => field.toJSON(key));
  return {
    custom_id: customId,
    title,
    components: content ? [{ type: ComponentType.TextDisplay, content }, ...labels] : labels,
  };
}

export const stringSelectOptions = (options: readonly StringSelectChoice[]) =>
  options.map(({ emoji, ...option }) => ({
    ...option,
    emoji: emoji ? { name: emoji } : undefined,
  }));

export function stringSelectPayload(
  customId: string,
  options: SelectMakeOptions & { options: readonly StringSelectChoice[] },
): APIStringSelectComponent {
  return {
    type: ComponentType.StringSelect,
    custom_id: customId,
    options: stringSelectOptions(options.options),
    placeholder: options.placeholder,
    min_values: options.minValues,
    max_values: options.maxValues,
    disabled: options.disabled,
  };
}

export function buttonPayload(
  customId: string,
  options: ButtonMakeOptions,
): APIButtonComponentWithCustomId {
  const style = buttonStyle(options.style ?? "secondary");
  if (!options.label && !options.emoji) throw new Error("Button requires a label or emoji");

  return {
    type: ComponentType.Button,
    custom_id: customId,
    style,
    label: options.label,
    emoji: options.emoji ? { name: options.emoji } : undefined,
    disabled: options.disabled,
  };
}

function buttonStyle(
  style: ButtonStyleName,
): Exclude<ButtonStyle, ButtonStyle.Link | ButtonStyle.Premium> {
  const styles = {
    primary: ButtonStyle.Primary,
    secondary: ButtonStyle.Secondary,
    success: ButtonStyle.Success,
    danger: ButtonStyle.Danger,
  } satisfies Record<ButtonStyleName, Exclude<ButtonStyle, ButtonStyle.Link | ButtonStyle.Premium>>;
  return styles[style];
}

type NativeSelect =
  | APIUserSelectComponent
  | APIRoleSelectComponent
  | APIChannelSelectComponent
  | APIMentionableSelectComponent;

export function nativeSelectPayload<Type extends NativeSelect["type"]>(
  customId: string,
  options: SelectMakeOptions,
  type: Type,
  channelTypes?: readonly ChannelType[],
): Extract<NativeSelect, { type: Type }> {
  return {
    type,
    custom_id: customId,
    placeholder: options.placeholder,
    min_values: options.minValues,
    max_values: options.maxValues,
    disabled: options.disabled,
    channel_types: channelTypes,
  } as Extract<NativeSelect, { type: Type }>;
}
