import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandOption,
  type RESTPostAPIApplicationCommandsJSONBody,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type MessageContextMenuCommandInteraction,
  type UserContextMenuCommandInteraction,
} from "discord.js";

import type { BoundMake, BoundOpen } from "./components.js";
import type { CommandAvailability } from "./internal/command-registry.js";
import type { AnyGuard, GuardExtensions } from "./guards.js";
import {
  type OptionData,
  type OptionDescriptor,
  type OptionValue,
  type OptionValues,
} from "./options.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";
import type { BoundMount, ViewResponse } from "./integrations.js";

/** A command's options by handler key. */
export type OptionMap = Record<string, OptionDescriptor<any>>;
/** What a command handler returns: a reply, a modal from `open()`, a view, or nothing. */
export type CommandResponse = ResponseValue | WrappedResponse | ViewResponse;

/** What every command handler receives. */
export interface CommandBaseContext<Interaction> {
  /** The Discord.js interaction. */
  interaction: Interaction;
  /** Creates a button or select menu that only this user can use. */
  make: BoundMake;
  /** Creates a modal that only this user can submit. Return it to show it. */
  open: BoundOpen;
  /** Sends a view and returns its handle. */
  mount: BoundMount;
}

/** What a slash command's `run` receives, including values from its guards. */
export type SlashCommandContext<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
> = CommandBaseContext<ChatInputCommandInteraction> &
  GuardExtensions<Guards> & {
    /** The options the user filled in, by handler key. */
    options: OptionValues<Options>;
  };

type AutocompleteWireValue<Descriptor> =
  Exclude<OptionValue<Descriptor>, undefined> extends string | number | boolean
    ? Exclude<OptionValue<Descriptor>, undefined>
    : string;

/** The options filled in so far. Users, roles, channels and attachments are IDs. */
export type AutocompleteOptionValues<Options extends OptionMap> = Partial<{
  [Key in keyof Options]: AutocompleteWireValue<Options[Key]>;
}>;

type AutocompleteValue<Descriptor> = Extract<
  Exclude<OptionValue<Descriptor>, undefined>,
  string | number
>;

type AutocompleteKey<Options extends OptionMap> = {
  [Key in keyof Options]: AutocompleteValue<Options[Key]> extends never ? never : Key;
}[keyof Options];

/** What an autocomplete function receives. */
export type AutocompleteContext<
  Options extends OptionMap,
  Key extends AutocompleteKey<Options> = AutocompleteKey<Options>,
> = {
  /** The Discord.js interaction. */
  interaction: AutocompleteInteraction;
  /** The options filled in so far. Users, roles, channels and attachments are IDs. */
  options: AutocompleteOptionValues<Options>;
  /** What the user has typed. */
  value: AutocompleteValue<Options[Key]>;
};

/** A suggestion shown while the user types. */
export interface AutocompleteChoice<Value extends string | number = string | number> {
  /** The text the user sees. */
  name: string;
  /** The value the command receives. */
  value: Value;
}

/** Autocomplete functions by option key. */
export type AutocompleteHandlers<Options extends OptionMap> = Partial<{
  [Key in AutocompleteKey<Options>]: (
    context: AutocompleteContext<Options, Key>,
  ) =>
    | readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]
    | Promise<readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]>;
}>;

/** A slash command or subcommand with a handler. */
export interface SlashLeafConfig<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  /** The name shown in Discord: lowercase, without spaces, up to 32 characters. */
  name: string;
  /** The description shown in Discord, up to 100 characters. */
  description: string;
  /** The command's options. Each key names the value in `run`'s `options`. */
  options?: Options;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
  /** Suggests up to 25 choices while the user types, by option key. Guards don't run first. */
  autocomplete?: AutocompleteHandlers<Options>;
  /**
   * Acknowledges the command before guards and `run`, for work that takes over three seconds.
   *
   * @defaultValue false
   */
  defer?: boolean;
  /**
   * Shows replies only to the user who ran the command.
   *
   * @defaultValue false
   */
  ephemeral?: boolean;
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: (
    context: CommandBaseContext<ChatInputCommandInteraction> & {
      options: OptionValues<Options>;
      /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
      error: Error;
    },
  ) => CommandResponse | Promise<CommandResponse>;
  /** Handles the command and returns its reply. */
  run(context: SlashCommandContext<Options, Guards>): CommandResponse | Promise<CommandResponse>;
  commands?: never;
  groups?: never;
}

/** A slash command that only holds subcommands. */
export interface SlashRootConfig extends CommandAvailability {
  /** The name shown in Discord: lowercase, without spaces, up to 32 characters. */
  name: string;
  /** The command's description, up to 100 characters. Discord doesn't show it for subcommands. */
  description: string;
  /** Subcommands, such as `/config show`. */
  commands?: readonly AnySlashCommandDefinition[];
  /** Groups of subcommands, such as `/config roles add`. Create them with `command.group()`. */
  groups?: readonly CommandGroupDefinition[];
  options?: never;
  guards?: never;
  autocomplete?: never;
  defer?: never;
  ephemeral?: never;
  onError?: never;
  run?: never;
}

/** A slash command or subcommand. Create one with {@link command}. */
export interface SlashCommandDefinition<
  Options extends OptionMap = OptionMap,
  Guards extends readonly AnyGuard[] | undefined = readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  readonly commandKind: "slash";
  readonly name: string;
  readonly description: string;
  readonly options?: Options;
  readonly guards?: Guards;
  readonly autocomplete?: AutocompleteHandlers<Options>;
  readonly defer?: boolean;
  readonly ephemeral?: boolean;
  readonly onError?: SlashLeafConfig<Options, Guards>["onError"];
  readonly run?: SlashLeafConfig<Options, Guards>["run"];
  readonly commands?: readonly SlashCommandDefinition[];
  readonly groups?: readonly CommandGroupDefinition[];
}

/** A group of subcommands. Create one with `command.group()`. */
export interface CommandGroupDefinition {
  readonly commandKind: "group";
  /** The name shown in Discord: lowercase, without spaces, up to 32 characters. */
  readonly name: string;
  /** The group's description, up to 100 characters. */
  readonly description: string;
  /** The group's subcommands. */
  readonly commands: readonly AnySlashCommandDefinition[];
}

/** Any slash command, whatever its options and guards. */
export type AnySlashCommandDefinition = SlashCommandDefinition<any, any>;

/** The type of {@link command}. */
export interface CommandFactory {
  /**
   * Defines a slash command or subcommand.
   *
   * @param config - The command's name, description, options and handler.
   * @returns The command, for a module's `commands`.
   * @throws Error if the name is empty.
   *
   * @example
   * ```ts
   * const greet = command({
   *   name: "greet",
   *   description: "Greet someone",
   *   options: { user: option.user("Who to greet") },
   *   run: ({ options }) => `Hello, ${options.user.displayName}!`,
   * });
   * ```
   */
  <
    const Options extends OptionMap = Record<never, never>,
    const Guards extends readonly AnyGuard[] | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards>,
  ): SlashCommandDefinition<Options, Guards>;
  /**
   * Defines a slash command that holds subcommands.
   *
   * @param config - The command's name, description, subcommands and groups.
   * @returns The command, for a module's `commands`.
   * @throws Error if the name is empty or there are no subcommands or groups.
   *
   * @example
   * ```ts
   * const config = command({
   *   name: "config",
   *   description: "Change the bot's settings",
   *   commands: [show, reset],
   * });
   * ```
   */
  (config: SlashRootConfig): SlashCommandDefinition;
  /**
   * Groups subcommands under a shared name, such as `roles` in `/config roles add`.
   *
   * @param config - The group's name, description and subcommands.
   * @returns The group, for a command's `groups`.
   * @throws Error if the name or `commands` is empty.
   */
  group(config: Omit<CommandGroupDefinition, "commandKind">): CommandGroupDefinition;
}

/** Defines a slash command, subcommand or subcommand group. */
export const command: CommandFactory = Object.assign(
  <
    const Options extends OptionMap = Record<never, never>,
    const Guards extends readonly AnyGuard[] | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards> | SlashRootConfig,
  ): SlashCommandDefinition<Options, Guards> => {
    validateName(config.name, "Command");
    if (!("run" in config) && !config.commands?.length && !config.groups?.length) {
      throw new Error(`Command ${config.name} must define run, commands, or groups`);
    }
    return { ...config, commandKind: "slash" } as SlashCommandDefinition<Options, Guards>;
  },
  {
    group(config: Omit<CommandGroupDefinition, "commandKind">): CommandGroupDefinition {
      validateName(config.name, "Command group");
      if (!config.commands.length)
        throw new Error(`Command group ${config.name} must contain commands`);
      return { ...config, commandKind: "group" };
    },
  },
);

/** A user or message command. */
interface ContextCommandConfig<
  Interaction,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  /** The name shown in the **Apps** menu, up to 32 characters. */
  name: string;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
  /**
   * Acknowledges the command before guards and `run`, for work that takes over three seconds.
   *
   * @defaultValue false
   */
  defer?: boolean;
  /**
   * Shows replies only to the user who ran the command.
   *
   * @defaultValue false
   */
  ephemeral?: boolean;
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: (
    context: CommandBaseContext<Interaction> & {
      target: InteractionTarget<Interaction>;
      /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
      error: Error;
    },
  ) => CommandResponse | Promise<CommandResponse>;
  /** Handles the command and returns its reply. `target` is the selected user or message. */
  run(
    context: CommandBaseContext<Interaction> &
      GuardExtensions<Guards> & { target: InteractionTarget<Interaction> },
  ): CommandResponse | Promise<CommandResponse>;
}

/** The user or message that a context-menu command was used on. */
export type InteractionTarget<Interaction> = Interaction extends UserContextMenuCommandInteraction
  ? UserContextMenuCommandInteraction["targetUser"]
  : Interaction extends MessageContextMenuCommandInteraction
    ? MessageContextMenuCommandInteraction["targetMessage"]
    : never;

/** A user or message command. Create one with {@link userCommand} or {@link messageCommand}. */
export interface ContextCommandDefinition<
  Kind extends "user" | "message",
  Interaction,
  Guards extends readonly AnyGuard[] | undefined,
> extends ContextCommandConfig<Interaction, Guards> {
  /** Tells user and message commands apart. */
  readonly commandKind: Kind;
}

/** A user command. Create one with {@link userCommand}. */
export type UserCommandDefinition<Guards extends readonly AnyGuard[] | undefined = any> =
  ContextCommandDefinition<"user", UserContextMenuCommandInteraction, Guards>;

/** A message command. Create one with {@link messageCommand}. */
export type MessageCommandDefinition<Guards extends readonly AnyGuard[] | undefined = any> =
  ContextCommandDefinition<"message", MessageContextMenuCommandInteraction, Guards>;

/**
 * Defines a command in a user's **Apps** menu.
 *
 * @param config - The command's name and handler. The handler's `target` is the user.
 * @returns The command, for a module's `commands`.
 *
 * @example
 * ```ts
 * const avatar = userCommand({
 *   name: "Show avatar",
 *   run: ({ target }) => target.displayAvatarURL(),
 * });
 * ```
 */
export function userCommand<const Guards extends readonly AnyGuard[] | undefined = undefined>(
  config: ContextCommandConfig<UserContextMenuCommandInteraction, Guards>,
): UserCommandDefinition<Guards> {
  return { ...config, commandKind: "user" };
}

/**
 * Defines a command in a message's **Apps** menu.
 *
 * @param config - The command's name and handler. The handler's `target` is the message.
 * @returns The command, for a module's `commands`.
 *
 * @example
 * ```ts
 * const quote = messageCommand({
 *   name: "Quote",
 *   run: ({ target }) => `> ${target.content}`,
 * });
 * ```
 */
export function messageCommand<const Guards extends readonly AnyGuard[] | undefined = undefined>(
  config: ContextCommandConfig<MessageContextMenuCommandInteraction, Guards>,
): MessageCommandDefinition<Guards> {
  return { ...config, commandKind: "message" };
}

/** Any command that a module accepts. */
export type AnyCommandDefinition =
  | AnySlashCommandDefinition
  | UserCommandDefinition<any>
  | MessageCommandDefinition<any>;

export function serializeCommand(
  command: AnyCommandDefinition,
): RESTPostAPIApplicationCommandsJSONBody {
  if (command.commandKind === "user") {
    return { name: command.name, type: ApplicationCommandType.User };
  }
  if (command.commandKind === "message") {
    return { name: command.name, type: ApplicationCommandType.Message };
  }

  const options: APIApplicationCommandOption[] = [];
  for (const child of command.commands ?? []) {
    validateSubcommand(command.name, child);
    options.push({
      type: ApplicationCommandOptionType.Subcommand,
      name: child.name,
      description: child.description,
      options: serializeOptions(child),
    });
  }
  for (const group of command.groups ?? []) {
    options.push({
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: group.name,
      description: group.description,
      options: group.commands.map((child) => {
        validateSubcommand(`${command.name} ${group.name}`, child);
        return {
          type: ApplicationCommandOptionType.Subcommand,
          name: child.name,
          description: child.description,
          options: serializeOptions(child),
        };
      }),
    });
  }

  if (command.run) options.push(...serializeOptions(command));
  return {
    type: ApplicationCommandType.ChatInput,
    name: command.name,
    description: command.description,
    options,
  };
}

function validateSubcommand(parent: string, child: AnySlashCommandDefinition): void {
  if (!child.run) throw new Error(`Subcommand ${parent} ${child.name} must define run`);
  if (child.contexts || child.integrationTypes)
    throw new Error(
      `Set contexts and integration types on the root command for ${parent} ${child.name}`,
    );
}

export function serializeOptions(
  command: SlashCommandDefinition,
): APIApplicationCommandBasicOption[] {
  return Object.entries(command.options ?? {}).map(([key, descriptor]) => {
    const data = descriptor.toJSON(key);
    const autocomplete = key in (command.autocomplete ?? {}) ? true : data.autocomplete;
    return optionToApi({ ...data, autocomplete });
  });
}

function optionToApi(data: OptionData & { name: string }): APIApplicationCommandBasicOption {
  return {
    type: data.type,
    name: data.name,
    description: data.description,
    required: data.required,
    autocomplete: data.autocomplete,
    choices: data.choices,
    min_length: data.minLength,
    max_length: data.maxLength,
    min_value: data.minValue,
    max_value: data.maxValue,
    channel_types: data.channelTypes,
  } as APIApplicationCommandBasicOption;
}

function validateName(name: string, kind: string): void {
  if (!name.length) throw new Error(`${kind} name cannot be empty`);
}
