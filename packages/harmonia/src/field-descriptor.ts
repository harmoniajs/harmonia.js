import {
  ComponentType,
  TextInputStyle,
  type APIComponentInLabel,
  type APIFileUploadComponent,
  type APILabelComponent,
  type ChannelType,
} from "discord-api-types/v10";
import type { StringSelectChoice } from "./component-settings.js";
import { stringSelectOptions } from "./internal/component-payloads.js";
import { isPrimitive } from "./internal/values.js";
import type { ResolvedValues } from "./option-descriptor.js";

/** Settings that every field accepts. */
export interface BaseFieldConfig {
  /** Smaller text shown with the label, up to 100 characters. */
  readonly description?: string;
  /**
   * The field's ID in Discord.
   *
   * @defaultValue The field's key in `fields`.
   */
  readonly customId?: string;
}

/** Settings for `field.text()` and `field.paragraph()`. */
export interface TextFieldConfig extends BaseFieldConfig {
  /** The shortest text allowed. */
  readonly minLength?: number;
  /** The longest text allowed, up to 4,000 characters. */
  readonly maxLength?: number;
  /** A hint shown while the input is empty. */
  readonly placeholder?: string;
  /** Text to fill in when the modal opens. */
  readonly value?: string;
}

/** Settings for the fields that are select menus. */
export interface SelectFieldConfig extends BaseFieldConfig {
  /** The text shown before anything is picked, up to 150 characters. */
  readonly placeholder?: string;
}

/** Limits for the fields that take several values. */
export interface FieldLimits {
  /**
   * The fewest values the user has to pick.
   *
   * @defaultValue 1
   */
  readonly min?: number;
  /**
   * The most values the user can pick.
   *
   * @defaultValue Every item, or 25 users, roles or channels, or 10 files.
   */
  readonly max?: number;
}

/** Settings for `field.channel()` and `field.channels()`. */
export interface ChannelFieldConfig extends SelectFieldConfig {
  /**
   * The channel types to offer.
   *
   * @defaultValue Every type.
   */
  readonly channelTypes?: readonly ChannelType[];
}

/** Settings for `field.file()` and `field.files()`. */
export interface FileFieldConfig extends BaseFieldConfig {
  /**
   * The files to accept, such as `"image"` or `".pdf"`. Discord only looks at the file's extension.
   *
   * @defaultValue Every type.
   */
  readonly fileTypes?: Readonly<APIFileUploadComponent["file_types"]>;
}

/** An item in a radio or checkbox group. */
export type FieldChoice = Omit<StringSelectChoice, "emoji">;

/** The items to pick from: plain strings, or objects to show something other than the value. */
export interface FieldChoices<Choice extends string | FieldChoice> {
  readonly options: readonly Choice[];
}

type ChoiceValue<Choice> = Choice extends FieldChoice ? Choice["value"] : Choice;

/** Settings for `field.checkbox()`. */
export interface CheckboxFieldConfig extends BaseFieldConfig {
  /**
   * Whether it starts checked.
   *
   * @defaultValue false
   */
  readonly default?: boolean;
}

/** Settings for `field.color()`. */
export interface ColorFieldConfig extends BaseFieldConfig {
  /** The color to start with, such as `0x5865f2`. */
  readonly default?: number;
}

/** What the user entered or picked. Things that aren't text are sent as IDs. */
type Answer = string | number | boolean | readonly string[];

/** A submitted modal. The Gateway and HTTP each create one from their interaction. */
export interface SubmittedModal<Resolved extends ResolvedValues> {
  /** Finds a submitted component by its ID. */
  component(
    customId: string,
  ): { type: ComponentType; value?: Answer | null; values?: Answer } | undefined;
  /** Finds what Discord sent along for an ID. */
  readonly find: {
    readonly [Kind in keyof ResolvedValues]: (id: string) => Resolved[Kind] | null | undefined;
  };
}

type Reader<Value, Resolved extends ResolvedValues> = (
  answer: any,
  modal: SubmittedModal<Resolved>,
) => Value;

type WithoutId<Component> = Component extends unknown ? Omit<Component, "custom_id"> : never;

/** A field's settings. */
export interface FieldData {
  readonly label: string;
  readonly description?: string;
  readonly customId?: string;
  /** Discord's component. The ID is added when the modal opens. */
  readonly component: WithoutId<APIComponentInLabel>;
}

/**
 * A modal field. Create one with `field`.
 *
 * @typeParam Value - What the handler receives.
 * @typeParam Resolved - The runtime's users, roles, channels and attachments.
 */
export class FieldDescriptor<Value, Resolved extends ResolvedValues> {
  /** The field's settings. */
  readonly data: FieldData;

  protected readonly read: Reader<Value, Resolved>;

  constructor(data: FieldData, read: Reader<Value, Resolved>) {
    this.data = data;
    this.read = read;
  }

  /**
   * Converts the field to Discord's format.
   *
   * @param key - The field's key in `fields`.
   * @returns The component inside a label.
   */
  toJSON(key: string): APILabelComponent {
    const { label, description, customId = key, component } = this.data;
    return {
      type: ComponentType.Label,
      label,
      description,
      component: { ...component, custom_id: customId },
    };
  }

  /**
   * Reads the field. Harmonia calls this before `run`.
   *
   * @param modal - The submitted modal.
   * @param key - The field's key in `fields`.
   * @returns The value, or `undefined` if an optional field is empty.
   * @throws Error if Discord didn't send a required field.
   */
  extract(modal: SubmittedModal<Resolved>, key: string): Value {
    const { customId = key, component } = this.data;
    const submitted = modal.component(customId);
    // The type differs if the bot was updated while the modal was open.
    const answer =
      submitted?.type === component.type ? (submitted.value ?? submitted.values) : undefined;
    const empty =
      answer === undefined || answer === "" || (Array.isArray(answer) && !answer.length);
    if (empty && "required" in component && !component.required) return undefined as Value;
    if (answer === undefined) throw new Error(`Discord did not send the "${key}" field`);
    return this.read(answer, modal);
  }
}

/** A {@link FieldDescriptor} that the user has to fill in. */
export class RequiredField<Value, Resolved extends ResolvedValues> extends FieldDescriptor<
  Value,
  Resolved
> {
  /**
   * Lets the user leave the field empty.
   *
   * @returns A copy whose value is `undefined` when empty.
   */
  optional(): FieldDescriptor<Value | undefined, Resolved> {
    const component = { ...this.data.component, required: false };
    return new FieldDescriptor<Value | undefined, Resolved>({ ...this.data, component }, this.read);
  }
}

const choices = <Choice extends FieldChoice>(options: readonly (string | Choice)[]) =>
  options.map((option) =>
    isPrimitive(option, "string") ? { label: option, value: option } : option,
  );

const limits = ({ min, max }: FieldLimits, most: number) => ({
  min_values: min,
  max_values: max ?? most,
});

const menu = <Type extends ComponentType>(type: Type, { placeholder }: SelectFieldConfig) => ({
  type,
  placeholder,
});

const stringMenu = (config: SelectFieldConfig & FieldChoices<string | StringSelectChoice>) => ({
  ...menu(ComponentType.StringSelect, config),
  options: stringSelectOptions(choices(config.options)),
});

const channelMenu = (config: ChannelFieldConfig) => ({
  ...menu(ComponentType.ChannelSelect, config),
  channel_types: config.channelTypes && [...config.channelTypes],
});

const upload = ({ fileTypes }: FileFieldConfig) => ({
  type: ComponentType.FileUpload as const,
  file_types: fileTypes && [...fileTypes],
});

/** Keeps what Discord sent: text, a number, a boolean, or every picked value. */
const whole = (answer: any) => answer;

/** A menu sends an array, even for one value. */
const first = ([value]: any[]) => value;

/** The values a handler receives for a modal's fields. */
export type InferFields<Fields extends Record<string, FieldDescriptor<any, any>>> = {
  [Key in keyof Fields]: Fields[Key] extends FieldDescriptor<infer Value, any> ? Value : never;
};

/** Reads every field of a submitted modal, by key. */
export function readFields<
  Resolved extends ResolvedValues,
  Fields extends Record<string, FieldDescriptor<any, Resolved>>,
>(fields: Fields, modal: SubmittedModal<Resolved>): InferFields<Fields> {
  const entries = Object.entries(fields).map(([key, field]) => [key, field.extract(modal, key)]);
  return Object.fromEntries(entries) as InferFields<Fields>;
}

/** The type of `field`. */
export interface FieldFactory<Resolved extends ResolvedValues> {
  /**
   * Defines a single-line text input.
   *
   * @param label - The text above the input, up to 45 characters.
   * @param config - Length limits, a placeholder and initial text.
   * @returns A field whose value is a `string`.
   */
  text(label: string, config?: TextFieldConfig): RequiredField<string, Resolved>;
  /**
   * Defines a multi-line text input.
   *
   * @param label - The text above the input, up to 45 characters.
   * @param config - Length limits, a placeholder and initial text.
   * @returns A field whose value is a `string`.
   */
  paragraph(label: string, config?: TextFieldConfig): RequiredField<string, Resolved>;
  /**
   * Defines a menu to pick one of your own items from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - Up to 25 items, and a placeholder.
   * @returns A field whose value is the item's value.
   *
   * @example
   * ```ts
   * field.select("Why?", { options: ["Spam", "Cheating"] });
   * ```
   */
  select<const Choice extends string | StringSelectChoice>(
    label: string,
    config: SelectFieldConfig & FieldChoices<Choice>,
  ): RequiredField<ChoiceValue<Choice>, Resolved>;
  /**
   * Defines a menu to pick several of your own items from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - Up to 25 items, a placeholder and limits.
   * @returns A field whose value is an array of the picked items' values.
   */
  multiselect<const Choice extends string | StringSelectChoice>(
    label: string,
    config: SelectFieldConfig & FieldLimits & FieldChoices<Choice>,
  ): RequiredField<ChoiceValue<Choice>[], Resolved>;
  /**
   * Defines a list of radio buttons, which shows every item at once.
   *
   * @param label - The text above the list, up to 45 characters.
   * @param config - Two to ten items.
   * @returns A field whose value is the item's value.
   */
  radio<const Choice extends string | FieldChoice>(
    label: string,
    config: BaseFieldConfig & FieldChoices<Choice>,
  ): RequiredField<ChoiceValue<Choice>, Resolved>;
  /**
   * Defines a list of checkboxes.
   *
   * @param label - The text above the list, up to 45 characters.
   * @param config - Up to ten items, and limits.
   * @returns A field whose value is an array of the checked items' values.
   */
  checkboxes<const Choice extends string | FieldChoice>(
    label: string,
    config: BaseFieldConfig & FieldLimits & FieldChoices<Choice>,
  ): RequiredField<ChoiceValue<Choice>[], Resolved>;
  /**
   * Defines a single checkbox. The user can always leave it unchecked.
   *
   * @param label - The text next to the checkbox, up to 45 characters.
   * @param config - Whether it starts checked.
   * @returns A field whose value is a `boolean`.
   */
  checkbox(label: string, config?: CheckboxFieldConfig): FieldDescriptor<boolean, Resolved>;
  /**
   * Defines a menu to pick a user from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder.
   * @returns A field whose value is a Discord.js user, or Discord's payload over HTTP.
   */
  user(label: string, config?: SelectFieldConfig): RequiredField<Resolved["user"], Resolved>;
  /**
   * Defines a menu to pick several users from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder and limits.
   * @returns A field whose value is an array of Discord.js users, or Discord's payloads over HTTP.
   */
  users(
    label: string,
    config?: SelectFieldConfig & FieldLimits,
  ): RequiredField<Resolved["user"][], Resolved>;
  /**
   * Defines a menu to pick a role from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder.
   * @returns A field whose value is a Discord.js role, or Discord's payload over HTTP.
   */
  role(label: string, config?: SelectFieldConfig): RequiredField<Resolved["role"], Resolved>;
  /**
   * Defines a menu to pick several roles from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder and limits.
   * @returns A field whose value is an array of Discord.js roles, or Discord's payloads over HTTP.
   */
  roles(
    label: string,
    config?: SelectFieldConfig & FieldLimits,
  ): RequiredField<Resolved["role"][], Resolved>;
  /**
   * Defines a menu to pick a channel from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder and the allowed channel types.
   * @returns A field whose value is a Discord.js channel, or Discord's payload over HTTP.
   */
  channel(label: string, config?: ChannelFieldConfig): RequiredField<Resolved["channel"], Resolved>;
  /**
   * Defines a menu to pick several channels from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder, the allowed channel types and limits.
   * @returns A field whose value is an array of Discord.js channels, or Discord's payloads over
   * HTTP.
   */
  channels(
    label: string,
    config?: ChannelFieldConfig & FieldLimits,
  ): RequiredField<Resolved["channel"][], Resolved>;
  /**
   * Defines a menu to pick a user or a role from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder.
   * @returns A field whose value is a Discord.js member, user or role, or Discord's user or role
   * payload over HTTP.
   */
  mentionable(
    label: string,
    config?: SelectFieldConfig,
  ): RequiredField<Resolved["mentionable"], Resolved>;
  /**
   * Defines a menu to pick several users and roles from.
   *
   * @param label - The text above the menu, up to 45 characters.
   * @param config - A placeholder and limits.
   * @returns A field whose value is an array of Discord.js members, users and roles, or Discord's
   * payloads over HTTP.
   */
  mentionables(
    label: string,
    config?: SelectFieldConfig & FieldLimits,
  ): RequiredField<Resolved["mentionable"][], Resolved>;
  /**
   * Defines an upload for one file.
   *
   * @param label - The text above the upload, up to 45 characters.
   * @param config - The allowed file types.
   * @returns A field whose value is a Discord.js attachment, or Discord's payload over HTTP.
   */
  file(label: string, config?: FileFieldConfig): RequiredField<Resolved["attachment"], Resolved>;
  /**
   * Defines an upload for several files.
   *
   * @param label - The text above the upload, up to 45 characters.
   * @param config - The allowed file types and limits.
   * @returns A field whose value is an array of Discord.js attachments, or Discord's payloads over
   * HTTP.
   */
  files(
    label: string,
    config?: FileFieldConfig & FieldLimits,
  ): RequiredField<Resolved["attachment"][], Resolved>;
  /**
   * Defines a color picker.
   *
   * @param label - The text above the picker, up to 45 characters.
   * @param config - The color to start with.
   * @returns A field whose value is a `number`, such as `0x5865f2`.
   */
  color(label: string, config?: ColorFieldConfig): RequiredField<number, Resolved>;
}

/** Creates `field` for one runtime. */
export function createFieldFactory<Resolved extends ResolvedValues>(): FieldFactory<Resolved> {
  type Kind = keyof ResolvedValues;
  type Modal = SubmittedModal<Resolved>;

  function define<Value>(
    label: string,
    { description, customId }: BaseFieldConfig,
    component: FieldData["component"],
    read: Reader<Value, Resolved>,
  ) {
    const data = { label, description, customId, component: { ...component, required: true } };
    return new RequiredField<Value, Resolved>(data, read);
  }

  const input = (style: TextInputStyle, label: string, config: TextFieldConfig) =>
    define(
      label,
      config,
      {
        type: ComponentType.TextInput,
        style,
        min_length: config.minLength,
        max_length: config.maxLength,
        placeholder: config.placeholder,
        value: config.value,
      },
      whole,
    );

  function find<K extends Kind>(modal: Modal, kind: K, id: string): Resolved[K] {
    const value = modal.find[kind](id);
    if (value === null || value === undefined)
      throw new Error(`Discord did not resolve ${kind} ${id}`);
    return value;
  }

  const one =
    <K extends Kind>(kind: K) =>
    ([id]: readonly [string], modal: Modal) =>
      find(modal, kind, id);

  const many =
    <K extends Kind>(kind: K) =>
    (ids: readonly string[], modal: Modal) =>
      ids.map((id) => find(modal, kind, id));

  return {
    text: (label, config = {}) => input(TextInputStyle.Short, label, config),
    paragraph: (label, config = {}) => input(TextInputStyle.Paragraph, label, config),
    select: (label, config) => define(label, config, stringMenu(config), first),
    multiselect: (label, config) =>
      define(
        label,
        config,
        {
          ...stringMenu(config),
          ...limits(config, config.options.length),
        },
        whole,
      ),
    radio: (label, config) =>
      define(
        label,
        config,
        { type: ComponentType.RadioGroup, options: choices(config.options) },
        whole,
      ),
    checkboxes: (label, config) =>
      define(
        label,
        config,
        {
          type: ComponentType.CheckboxGroup,
          options: choices(config.options),
          ...limits(config, config.options.length),
        },
        whole,
      ),
    checkbox: (label, { description, customId, default: checked } = {}) =>
      new FieldDescriptor(
        {
          label,
          description,
          customId,
          component: { type: ComponentType.Checkbox, default: checked },
        },
        whole,
      ),
    user: (label, config = {}) =>
      define(label, config, menu(ComponentType.UserSelect, config), one("user")),
    users: (label, config = {}) =>
      define(
        label,
        config,
        { ...menu(ComponentType.UserSelect, config), ...limits(config, 25) },
        many("user"),
      ),
    role: (label, config = {}) =>
      define(label, config, menu(ComponentType.RoleSelect, config), one("role")),
    roles: (label, config = {}) =>
      define(
        label,
        config,
        { ...menu(ComponentType.RoleSelect, config), ...limits(config, 25) },
        many("role"),
      ),
    channel: (label, config = {}) => define(label, config, channelMenu(config), one("channel")),
    channels: (label, config = {}) =>
      define(label, config, { ...channelMenu(config), ...limits(config, 25) }, many("channel")),
    mentionable: (label, config = {}) =>
      define(label, config, menu(ComponentType.MentionableSelect, config), one("mentionable")),
    mentionables: (label, config = {}) =>
      define(
        label,
        config,
        { ...menu(ComponentType.MentionableSelect, config), ...limits(config, 25) },
        many("mentionable"),
      ),
    file: (label, config = {}) => define(label, config, upload(config), one("attachment")),
    files: (label, config = {}) =>
      define(label, config, { ...upload(config), ...limits(config, 10) }, many("attachment")),
    color: (label, config = {}) =>
      define(label, config, { type: ComponentType.ColorPicker, default: config.default }, whole),
  };
}
