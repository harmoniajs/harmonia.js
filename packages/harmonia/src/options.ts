import type { ChatInputCommandInteraction, CommandInteractionOption } from "discord.js";
import {
  createOptionFactory,
  type OptionDescriptor as Descriptor,
  type OptionFactory,
} from "./option-descriptor.js";

export type {
  BaseOptionConfig,
  ChannelOptionConfig,
  NumericOptionConfig,
  OptionValue,
  OptionValues,
  PartialOptionValues,
  StringOptionConfig,
} from "./option-descriptor.js";

/**
 * A command option. Create one with {@link option}.
 *
 * @typeParam Value - What the handler receives.
 */
export type OptionDescriptor<Value> = Descriptor<Value, ChatInputCommandInteraction>;

type Resolved<Key extends keyof CommandInteractionOption> = NonNullable<
  CommandInteractionOption[Key]
>;

/** The Discord.js values of options that Discord sends as IDs. */
interface GatewayValues {
  user: Resolved<"user">;
  role: Resolved<"role">;
  channel: Resolved<"channel">;
  mentionable: Resolved<"member" | "role" | "user">;
  attachment: Resolved<"attachment">;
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
export const option: OptionFactory<ChatInputCommandInteraction, GatewayValues> =
  createOptionFactory<ChatInputCommandInteraction, GatewayValues>({
    string: ({ options }, name, required) => options.getString(name, required),
    integer: ({ options }, name, required) => options.getInteger(name, required),
    number: ({ options }, name, required) => options.getNumber(name, required),
    boolean: ({ options }, name, required) => options.getBoolean(name, required),
    user: ({ options }, name, required) => options.getUser(name, required),
    role: ({ options }, name, required) => options.getRole(name, required),
    channel: ({ options }, name, required, { channelTypes }) =>
      options.getChannel(name, required, channelTypes),
    mentionable: ({ options }, name, required) => options.getMentionable(name, required),
    attachment: ({ options }, name, required) => options.getAttachment(name, required),
  });
