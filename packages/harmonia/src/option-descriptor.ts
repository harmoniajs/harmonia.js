import {
  ApplicationCommandOptionType,
  type APIApplicationCommandOptionChoice,
  type ApplicationCommandOptionAllowedChannelType,
} from "discord-api-types/v10";

/** An option's settings. */
export interface OptionData {
  readonly type: Exclude<
    ApplicationCommandOptionType,
    ApplicationCommandOptionType.Subcommand | ApplicationCommandOptionType.SubcommandGroup
  >;
  readonly name?: string;
  readonly description: string;
  readonly required: boolean;
  readonly autocomplete?: boolean;
  readonly choices?: readonly APIApplicationCommandOptionChoice[];
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly channelTypes?: readonly ApplicationCommandOptionAllowedChannelType[];
}

type OptionReader<Value, Source> = (
  source: Source,
  name: string,
  required: boolean,
  data: OptionData,
) => Value | null | undefined;

const noDefault = Symbol("harmonia.no-option-default");

/** Settings that every option accepts. */
export interface BaseOptionConfig {
  /**
   * The name shown in Discord.
   *
   * @defaultValue The option's key in `options`.
   */
  readonly name?: string;
}

/**
 * Settings for `option.string()`.
 *
 * @typeParam Value - The values of the choices.
 */
export interface StringOptionConfig<Value extends string = string> extends BaseOptionConfig {
  /**
   * Turns on autocomplete. Set automatically if the command has an autocomplete function for it.
   */
  readonly autocomplete?: boolean;
  /** Up to 25 values to pick from. Users can't enter anything else. */
  readonly choices?: readonly APIApplicationCommandOptionChoice<Value>[];
  /** The shortest text allowed. */
  readonly minLength?: number;
  /** The longest text allowed. */
  readonly maxLength?: number;
}

/**
 * Settings for `option.integer()` and `option.number()`.
 *
 * @typeParam Value - The values of the choices.
 */
export interface NumericOptionConfig<Value extends number = number> extends BaseOptionConfig {
  /**
   * Turns on autocomplete. Set automatically if the command has an autocomplete function for it.
   */
  readonly autocomplete?: boolean;
  /** Up to 25 values to pick from. Users can't enter anything else. */
  readonly choices?: readonly APIApplicationCommandOptionChoice<Value>[];
  /** The lowest number allowed. */
  readonly minValue?: number;
  /** The highest number allowed. */
  readonly maxValue?: number;
}

/** Settings for `option.channel()`. */
export interface ChannelOptionConfig extends BaseOptionConfig {
  /**
   * The channel types to offer.
   *
   * @defaultValue Every type.
   */
  readonly channelTypes?: readonly ApplicationCommandOptionAllowedChannelType[];
}

/** The value a handler receives for an option. */
export type OptionValue<Descriptor> =
  Descriptor extends OptionDescriptor<infer Value, any> ? Value : never;

/** The values a handler receives for a command's options. */
export type OptionValues<Descriptors extends Record<string, OptionDescriptor<any, any>>> = {
  [Key in keyof Descriptors]: OptionValue<Descriptors[Key]>;
};

/** {@link OptionValues} where any value can be missing. */
export type PartialOptionValues<Descriptors extends Record<string, OptionDescriptor<any, any>>> =
  Partial<OptionValues<Descriptors>>;

type AutocompleteWireValue<Descriptor> =
  Exclude<OptionValue<Descriptor>, undefined> extends string | number | boolean
    ? Exclude<OptionValue<Descriptor>, undefined>
    : string;

/** The options filled in so far. Users, roles, channels and attachments are IDs. */
export type AutocompleteOptionValues<Options extends Record<string, OptionDescriptor<any, any>>> =
  Partial<{
    [Key in keyof Options]: AutocompleteWireValue<Options[Key]>;
  }>;

/** What the user has typed into an option. */
export type AutocompleteValue<Descriptor> = Extract<
  Exclude<OptionValue<Descriptor>, undefined>,
  string | number
>;

/** The keys of the options that can have suggestions. */
export type AutocompleteKey<Options extends Record<string, OptionDescriptor<any, any>>> = {
  [Key in keyof Options]: AutocompleteValue<Options[Key]> extends never ? never : Key;
}[keyof Options];

/**
 * A command option. Create one with `option`.
 *
 * @typeParam Value - What the handler receives.
 * @typeParam Source - What the value is read from.
 */
export class OptionDescriptor<Value, Source> {
  /** The option's settings. */
  readonly data: OptionData;
  /** Whether the user has to fill it in. */
  readonly required: boolean;

  private readonly read: OptionReader<Value, Source>;
  private readonly defaultValue: Value | typeof noDefault;

  constructor(
    data: OptionData,
    read: OptionReader<Value, Source>,
    required = true,
    defaultValue: Value | typeof noDefault = noDefault,
  ) {
    this.data = data;
    this.read = read;
    this.required = required;
    this.defaultValue = defaultValue;
  }

  /**
   * Lets the user skip the option.
   *
   * @returns A copy whose value is `undefined` when skipped.
   */
  optional(): OptionDescriptor<Value | undefined, Source> {
    return new OptionDescriptor<Value | undefined, Source>(
      { ...this.data, required: false },
      this.read,
      false,
    );
  }

  /**
   * Lets the user skip the option and fills in a value. Discord doesn't show the default.
   *
   * @param value - The value to use when the option is skipped.
   * @returns A copy with the default.
   *
   * @example
   * ```ts
   * option.integer("How many results").default(10);
   * ```
   */
  default(value: Exclude<Value, undefined>): OptionDescriptor<Exclude<Value, undefined>, Source> {
    return new OptionDescriptor(
      { ...this.data, required: false },
      this.read as OptionReader<Exclude<Value, undefined>, Source>,
      false,
      value,
    );
  }

  /**
   * Returns the settings with the option's name filled in.
   *
   * @param fallbackName - The name to use if the settings don't have one.
   * @returns The option's settings, before conversion to Discord's format.
   * @throws Error if there is no name.
   */
  toJSON(fallbackName?: string): OptionData & { name: string } {
    const name = this.optionName(fallbackName);
    return { ...this.data, name };
  }

  /**
   * Reads the option. Harmonia calls this before `run`.
   *
   * @param source - The slash command interaction, or its options over HTTP.
   * @param fallbackName - The name to use if the settings don't have one.
   * @returns The value, the default, or `undefined` if an optional value is missing.
   * @throws Error if a required value or the name is missing.
   */
  extract(source: Source, fallbackName?: string): Value {
    const name = this.optionName(fallbackName);
    const value = this.read(source, name, this.required, this.data);

    if (value !== null && value !== undefined) return value;
    if (this.defaultValue !== noDefault) return this.defaultValue;
    if (this.required) throw new Error(`Required option "${name}" is missing`);

    return undefined as Value;
  }

  private optionName(fallbackName?: string): string {
    const name = this.data.name ?? fallbackName;
    if (!name) throw new Error("Option name is required for serialization and extraction");
    return name;
  }
}

/** Reads every option in a map, by key. */
export function readOptions<Source, Options extends Record<string, OptionDescriptor<any, Source>>>(
  options: Options | undefined,
  source: Source,
): OptionValues<Options> {
  const entries = Object.entries(options ?? {}).map(([key, option]) => [
    key,
    option.extract(source, key),
  ]);
  return Object.fromEntries(entries) as OptionValues<Options>;
}

/** The values of the options that Discord sends as IDs. */
export interface ResolvedValues {
  user: unknown;
  role: unknown;
  channel: unknown;
  mentionable: unknown;
  attachment: unknown;
}

type OptionReaders<Source, Resolved extends ResolvedValues> = {
  string: OptionReader<string, Source>;
  integer: OptionReader<number, Source>;
  number: OptionReader<number, Source>;
  boolean: OptionReader<boolean, Source>;
} & {
  [Kind in keyof ResolvedValues]: OptionReader<Resolved[Kind], Source>;
};

/** The type of `option`. */
export interface OptionFactory<Source, Resolved extends ResolvedValues> {
  /**
   * Defines a text option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and length limits.
   * @returns An option whose value is one of the choices, or any `string` without them.
   */
  string<const Value extends string = string>(
    description: string,
    config?: StringOptionConfig<Value>,
  ): OptionDescriptor<NoInfer<Value>, Source>;
  /**
   * Defines a whole number option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and limits.
   * @returns An option whose value is one of the choices, or any whole `number` without them.
   */
  integer<const Value extends number = number>(
    description: string,
    config?: NumericOptionConfig<Value>,
  ): OptionDescriptor<NoInfer<Value>, Source>;
  /**
   * Defines a number option that allows decimals.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and limits.
   * @returns An option whose value is one of the choices, or any `number` without them.
   */
  number<const Value extends number = number>(
    description: string,
    config?: NumericOptionConfig<Value>,
  ): OptionDescriptor<NoInfer<Value>, Source>;
  /**
   * Defines a true or false option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a `boolean`.
   */
  boolean(description: string, config?: BaseOptionConfig): OptionDescriptor<boolean, Source>;
  /**
   * Defines a user option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js user, or Discord's payload over HTTP.
   */
  user(description: string, config?: BaseOptionConfig): OptionDescriptor<Resolved["user"], Source>;
  /**
   * Defines a role option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js role, or Discord's payload over HTTP.
   */
  role(description: string, config?: BaseOptionConfig): OptionDescriptor<Resolved["role"], Source>;
  /**
   * Defines a channel option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name and allowed channel types.
   * @returns An option whose value is a Discord.js channel, or Discord's payload over HTTP.
   */
  channel(
    description: string,
    config?: ChannelOptionConfig,
  ): OptionDescriptor<Resolved["channel"], Source>;
  /**
   * Defines an option for a user or a role.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js member, user or role, or Discord's user or role
   * payload over HTTP.
   */
  mentionable(
    description: string,
    config?: BaseOptionConfig,
  ): OptionDescriptor<Resolved["mentionable"], Source>;
  /**
   * Defines a file upload option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js attachment, or Discord's payload over HTTP.
   */
  attachment(
    description: string,
    config?: BaseOptionConfig,
  ): OptionDescriptor<Resolved["attachment"], Source>;
}

/** Creates `option` for one runtime from the functions that read each kind of value. */
export function createOptionFactory<Source, Resolved extends ResolvedValues>(
  readers: OptionReaders<Source, Resolved>,
): OptionFactory<Source, Resolved> {
  const define =
    <Value>(type: OptionData["type"], read: OptionReader<Value, Source>) =>
    <Choice extends Value>(description: string, config: Partial<OptionData> = {}) =>
      new OptionDescriptor(
        { required: true, ...config, type, description },
        // Discord only sends values that are in `choices`.
        read as OptionReader<Choice, Source>,
      );
  return {
    string: define(ApplicationCommandOptionType.String, readers.string),
    integer: define(ApplicationCommandOptionType.Integer, readers.integer),
    number: define(ApplicationCommandOptionType.Number, readers.number),
    boolean: define(ApplicationCommandOptionType.Boolean, readers.boolean),
    user: define(ApplicationCommandOptionType.User, readers.user),
    role: define(ApplicationCommandOptionType.Role, readers.role),
    channel: define(ApplicationCommandOptionType.Channel, readers.channel),
    mentionable: define(ApplicationCommandOptionType.Mentionable, readers.mentionable),
    attachment: define(ApplicationCommandOptionType.Attachment, readers.attachment),
  };
}
