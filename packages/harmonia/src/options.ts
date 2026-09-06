import {
  ApplicationCommandOptionType,
  type ApplicationCommandOptionAllowedChannelTypes,
  type ApplicationCommandOptionChoiceData,
  type ChatInputCommandInteraction,
  type CommandInteractionOption,
} from "discord.js";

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

export interface BaseOptionConfig {
  readonly name?: string;
}

export interface StringOptionConfig extends BaseOptionConfig {
  readonly autocomplete?: boolean;
  readonly choices?: readonly ApplicationCommandOptionChoiceData<string>[];
  readonly minLength?: number;
  readonly maxLength?: number;
}

export interface NumericOptionConfig extends BaseOptionConfig {
  readonly autocomplete?: boolean;
  readonly choices?: readonly ApplicationCommandOptionChoiceData<number>[];
  readonly minValue?: number;
  readonly maxValue?: number;
}

export interface ChannelOptionConfig extends BaseOptionConfig {
  readonly channelTypes?: readonly ApplicationCommandOptionAllowedChannelTypes[];
}

export type OptionValue<Descriptor> =
  Descriptor extends OptionDescriptor<infer Value> ? Value : never;

export type OptionValues<Descriptors extends Record<string, OptionDescriptor<any>>> = {
  [Key in keyof Descriptors]: OptionValue<Descriptors[Key]>;
};

export type PartialOptionValues<Descriptors extends Record<string, OptionDescriptor<any>>> =
  Partial<OptionValues<Descriptors>>;

export class OptionDescriptor<Value> {
  readonly data: OptionData;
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

  optional(): OptionDescriptor<Value | undefined> {
    return new OptionDescriptor({ ...this.data, required: false }, this.read, false);
  }

  default(value: Exclude<Value, undefined>): OptionDescriptor<Exclude<Value, undefined>> {
    // SAFETY: default() removes undefined and this descriptor's reader only returns its declared value.
    return new OptionDescriptor(
      { ...this.data, required: false },
      this.read as OptionReader<Exclude<Value, undefined>>,
      false,
      value,
    );
  }

  toJSON(fallbackName?: string): OptionData & { name: string } {
    const name = this.optionName(fallbackName);
    return { ...this.data, name };
  }

  extract(interaction: ChatInputCommandInteraction, fallbackName?: string): Value {
    const name = this.optionName(fallbackName);
    const value = this.read(interaction, name, this.required);

    if (value !== null && value !== undefined) return value;
    if (this.defaultValue !== noDefault) return this.defaultValue;
    if (this.required) throw new Error(`Required option "${name}" is missing`);

    // SAFETY: only optional descriptors reach this branch, and optional() adds undefined to Value.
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
  // SAFETY: each option factory passes fields allowed by its matching Discord option type.
  return new OptionDescriptor({ type, description, required: true, ...config } as OptionData, read);
}

export const option = {
  string(description: string, config: StringOptionConfig = {}): OptionDescriptor<string> {
    return createOption(
      ApplicationCommandOptionType.String,
      description,
      config,
      (interaction, name, required) => interaction.options.getString(name, required),
    );
  },

  integer(description: string, config: NumericOptionConfig = {}): OptionDescriptor<number> {
    return createOption(
      ApplicationCommandOptionType.Integer,
      description,
      config,
      (interaction, name, required) => interaction.options.getInteger(name, required),
    );
  },

  number(description: string, config: NumericOptionConfig = {}): OptionDescriptor<number> {
    return createOption(
      ApplicationCommandOptionType.Number,
      description,
      config,
      (interaction, name, required) => interaction.options.getNumber(name, required),
    );
  },

  boolean(description: string, config: BaseOptionConfig = {}): OptionDescriptor<boolean> {
    return createOption(
      ApplicationCommandOptionType.Boolean,
      description,
      config,
      (interaction, name, required) => interaction.options.getBoolean(name, required),
    );
  },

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
