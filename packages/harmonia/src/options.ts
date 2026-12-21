import {
  ApplicationCommandOptionType,
  type ApplicationCommandOptionAllowedChannelTypes,
  type ApplicationCommandOptionChoiceData,
  type ChatInputCommandInteraction,
  type CommandInteractionOption,
} from "discord.js";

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
  readonly choices?: readonly ApplicationCommandOptionChoiceData<string | number>[];
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly channelTypes?: readonly ApplicationCommandOptionAllowedChannelTypes[];
}

type OptionReader<Value> = (
  interaction: ChatInputCommandInteraction,
  name: string,
  required: boolean,
) => Value | null;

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

/** Settings for `option.string()`. */
export interface StringOptionConfig extends BaseOptionConfig {
  /**
   * Turns on autocomplete. Set automatically if the command has an autocomplete function for it.
   */
  readonly autocomplete?: boolean;
  /** Up to 25 values to pick from. Users can't enter anything else. */
  readonly choices?: readonly ApplicationCommandOptionChoiceData<string>[];
  /** The shortest text allowed. */
  readonly minLength?: number;
  /** The longest text allowed. */
  readonly maxLength?: number;
}

/** Settings for `option.integer()` and `option.number()`. */
export interface NumericOptionConfig extends BaseOptionConfig {
  /**
   * Turns on autocomplete. Set automatically if the command has an autocomplete function for it.
   */
  readonly autocomplete?: boolean;
  /** Up to 25 values to pick from. Users can't enter anything else. */
  readonly choices?: readonly ApplicationCommandOptionChoiceData<number>[];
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
  readonly channelTypes?: readonly ApplicationCommandOptionAllowedChannelTypes[];
}

/** The value a handler receives for an option. */
export type OptionValue<Descriptor> =
  Descriptor extends OptionDescriptor<infer Value> ? Value : never;

/** The values a handler receives for a command's options. */
export type OptionValues<Descriptors extends Record<string, OptionDescriptor<any>>> = {
  [Key in keyof Descriptors]: OptionValue<Descriptors[Key]>;
};

/** {@link OptionValues} where any value can be missing. */
export type PartialOptionValues<Descriptors extends Record<string, OptionDescriptor<any>>> =
  Partial<OptionValues<Descriptors>>;

/**
 * A command option. Create one with {@link option}.
 *
 * @typeParam Value - What the handler receives.
 */
export class OptionDescriptor<Value> {
  /** The option's settings. */
  readonly data: OptionData;
  /** Whether the user has to fill it in. */
  readonly required: boolean;

  private readonly read: OptionReader<Value>;
  private readonly defaultValue: Value | typeof noDefault;

  constructor(
    data: OptionData,
    read: OptionReader<Value>,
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
  optional(): OptionDescriptor<Value | undefined> {
    return new OptionDescriptor({ ...this.data, required: false }, this.read, false);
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
  default(value: Exclude<Value, undefined>): OptionDescriptor<Exclude<Value, undefined>> {
    return new OptionDescriptor(
      { ...this.data, required: false },
      this.read as OptionReader<Exclude<Value, undefined>>,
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
   * Reads the option from an interaction. Harmonia calls this before `run`.
   *
   * @param interaction - The slash command interaction.
   * @param fallbackName - The name to use if the settings don't have one.
   * @returns The value, the default, or `undefined` if an optional value is missing.
   * @throws Error if a required value or the name is missing.
   */
  extract(interaction: ChatInputCommandInteraction, fallbackName?: string): Value {
    const name = this.optionName(fallbackName);
    const value = this.read(interaction, name, this.required);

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

type ResolvedOption<Key extends keyof CommandInteractionOption> = NonNullable<
  CommandInteractionOption[Key]
>;

function createOption<Value>(
  type: ApplicationCommandOptionType,
  description: string,
  config: BaseOptionConfig,
  read: OptionReader<Value>,
): OptionDescriptor<Value> {
  return new OptionDescriptor({ type, description, required: true, ...config } as OptionData, read);
}

/**
 * Defines slash command options. They're required unless you call `.optional()` or `.default()`.
 *
 * @example
 * ```ts
 * options: {
 *   query: option.string("What to search for", { maxLength: 100 }),
 *   limit: option.integer("How many results", { minValue: 1 }).default(10),
 * }
 * ```
 */
export const option = {
  /**
   * Defines a text option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and length limits.
   * @returns An option whose value is a `string`.
   */
  string(description: string, config: StringOptionConfig = {}): OptionDescriptor<string> {
    return createOption(
      ApplicationCommandOptionType.String,
      description,
      config,
      (interaction, name, required) => interaction.options.getString(name, required),
    );
  },

  /**
   * Defines a whole number option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and limits.
   * @returns An option whose value is a `number`.
   */
  integer(description: string, config: NumericOptionConfig = {}): OptionDescriptor<number> {
    return createOption(
      ApplicationCommandOptionType.Integer,
      description,
      config,
      (interaction, name, required) => interaction.options.getInteger(name, required),
    );
  },

  /**
   * Defines a number option that allows decimals.
   *
   * @param description - The description shown in Discord.
   * @param config - The name, choices and limits.
   * @returns An option whose value is a `number`.
   */
  number(description: string, config: NumericOptionConfig = {}): OptionDescriptor<number> {
    return createOption(
      ApplicationCommandOptionType.Number,
      description,
      config,
      (interaction, name, required) => interaction.options.getNumber(name, required),
    );
  },

  /**
   * Defines a true or false option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a `boolean`.
   */
  boolean(description: string, config: BaseOptionConfig = {}): OptionDescriptor<boolean> {
    return createOption(
      ApplicationCommandOptionType.Boolean,
      description,
      config,
      (interaction, name, required) => interaction.options.getBoolean(name, required),
    );
  },

  /**
   * Defines a user option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js user.
   */
  user(
    description: string,
    config: BaseOptionConfig = {},
  ): OptionDescriptor<ResolvedOption<"user">> {
    return createOption(
      ApplicationCommandOptionType.User,
      description,
      config,
      (interaction, name, required) => interaction.options.getUser(name, required),
    );
  },

  /**
   * Defines a role option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js role.
   */
  role(
    description: string,
    config: BaseOptionConfig = {},
  ): OptionDescriptor<ResolvedOption<"role">> {
    return createOption(
      ApplicationCommandOptionType.Role,
      description,
      config,
      (interaction, name, required) => interaction.options.getRole(name, required),
    );
  },

  /**
   * Defines a channel option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name and allowed channel types.
   * @returns An option whose value is a Discord.js channel.
   */
  channel(
    description: string,
    config: ChannelOptionConfig = {},
  ): OptionDescriptor<ResolvedOption<"channel">> {
    return createOption(
      ApplicationCommandOptionType.Channel,
      description,
      config,
      (interaction, name, required) =>
        interaction.options.getChannel(name, required, config.channelTypes),
    );
  },

  /**
   * Defines an option for a user or a role.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js member, user or role.
   */
  mentionable(
    description: string,
    config: BaseOptionConfig = {},
  ): OptionDescriptor<ResolvedOption<"member" | "role" | "user">> {
    return createOption(
      ApplicationCommandOptionType.Mentionable,
      description,
      config,
      (interaction, name, required) => interaction.options.getMentionable(name, required),
    );
  },

  /**
   * Defines a file upload option.
   *
   * @param description - The description shown in Discord.
   * @param config - The name.
   * @returns An option whose value is a Discord.js attachment.
   */
  attachment(
    description: string,
    config: BaseOptionConfig = {},
  ): OptionDescriptor<ResolvedOption<"attachment">> {
    return createOption(
      ApplicationCommandOptionType.Attachment,
      description,
      config,
      (interaction, name, required) => interaction.options.getAttachment(name, required),
    );
  },
} as const;
