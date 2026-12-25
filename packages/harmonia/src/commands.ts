import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  MessageContextMenuCommandInteraction,
  ModalSubmitInteraction,
  UserContextMenuCommandInteraction,
} from "discord.js";

import type { BotContext } from "./bot.js";
import type {
  CommandSettings,
  CommandTranslation,
  Translation,
  Translations,
} from "./command-settings.js";
import type { FieldMap } from "./fields.js";
import type { AnyGuard, GuardedContext } from "./guards.js";
import type { HandlerContext } from "./handler-context.js";
import type { Cooldown } from "./messages.js";
import type { FailedFormContext, FormContext, ModalForm } from "./modal-form.js";
import type {
  AutocompleteKey,
  AutocompleteOptionValues,
  AutocompleteValue,
} from "./option-descriptor.js";
import type { OptionDescriptor, OptionValues } from "./options.js";
import type { CommandResponse, ComponentResponse } from "./responses.js";

/** A command's options by handler key. */
export type OptionMap = Record<string, OptionDescriptor<any>>;

/** The fields of a command's `modal`, if it has one. */
type CommandFields = FieldMap | undefined;

/** What a command's `run` answers. With a `modal`, that's the submission. */
type Answered<Interaction, Fields extends CommandFields> = Fields extends FieldMap
  ? ModalSubmitInteraction
  : Interaction;

/** What a slash command's `run` receives. */
export type SlashCommandContext<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
  Fields extends CommandFields = undefined,
> = HandlerContext<Answered<ChatInputCommandInteraction, Fields>> &
  GuardedContext<Guards> &
  FormContext<Fields> & {
    /** The options the user filled in, by handler key. */
    options: OptionValues<Options>;
  };

/** What an autocomplete function receives. */
export interface AutocompleteContext<Options extends OptionMap> extends BotContext {
  /** The Discord.js interaction. */
  interaction: AutocompleteInteraction;
  /** The options filled in so far. Users, roles, channels and attachments are IDs. */
  options: AutocompleteOptionValues<Options>;
  /** What the user has typed, as text even for numbers. */
  value: string;
}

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
    context: AutocompleteContext<Options>,
  ) =>
    | readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]
    | Promise<readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]>;
}>;

interface WithModal<Fields extends CommandFields> {
  /**
   * Opens before `run`, which gets its `fields`. Create it with `modal()`, without an `id` or `run`.
   * Guards run before it opens, and again when it's submitted.
   */
  modal?: ModalForm<Fields>;
}

/** A slash command or subcommand with a handler. */
export interface SlashLeafConfig<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
  Fields extends CommandFields,
>
  extends CommandSettings, WithModal<Fields> {
  /** The name shown in Discord: lowercase, without spaces, up to 32 characters. */
  name: string;
  /** The description shown in Discord, up to 100 characters. */
  description: string;
  /** The command's options. Each key names the value in `run`'s `options`. */
  options?: Options;
  /** The name, description and options in other languages. */
  translations?: Translations<CommandTranslation<NoInfer<Options>>>;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
  /**
   * How long people wait after using this, such as `"10m"`, or an object to change who waits and
   * what they see. It doesn't count if a guard says no or something throws.
   *
   * @defaultValue No cooldown.
   */
  cooldown?: Cooldown;
  /** Suggests up to 25 choices while the user types, by option key. Guards don't run first. */
  autocomplete?: AutocompleteHandlers<Options>;
  /**
   * Acknowledges the command after guards pass and before `run`, for work that takes over three
   * seconds.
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
    context: HandlerContext<
      ChatInputCommandInteraction | Answered<ChatInputCommandInteraction, Fields>
    > &
      FailedFormContext<Fields> & {
        options: OptionValues<Options>;
        /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
        error: Error;
      },
  ) => ComponentResponse | Promise<ComponentResponse>;
  /** Handles the command and returns its reply. */
  run(
    context: SlashCommandContext<Options, Guards, Fields>,
  ): CommandResponse | Promise<CommandResponse>;
  commands?: never;
  groups?: never;
}

interface SlashRootSettings extends CommandSettings {
  /** The name shown in Discord: lowercase, without spaces, up to 32 characters. */
  name: string;
  /** The command's description, up to 100 characters. Discord doesn't show it for subcommands. */
  description: string;
  /** The name and description in other languages. Subcommands have their own. */
  translations?: Translations<Translation>;
  /** Subcommands, such as `/config show`. */
  commands?: readonly AnySlashCommandDefinition[];
  /** Groups of subcommands, such as `/config roles add`. Create them with `command.group()`. */
  groups?: readonly CommandGroupDefinition[];
  options?: never;
  guards?: never;
  cooldown?: never;
  autocomplete?: never;
  modal?: never;
  defer?: never;
  ephemeral?: never;
  onError?: never;
  run?: never;
}

/** A slash command that only holds subcommands. */
export type SlashRootConfig = SlashRootSettings &
  (
    | { commands: readonly AnySlashCommandDefinition[] }
    | { groups: readonly CommandGroupDefinition[] }
  );

/** A slash command or subcommand. Create one with {@link command}. */
export interface SlashCommandDefinition<
  Options extends OptionMap = OptionMap,
  Guards extends readonly AnyGuard[] | undefined = readonly AnyGuard[] | undefined,
> extends CommandSettings {
  readonly commandKind: "slash";
  readonly name: string;
  readonly description: string;
  readonly options?: Options;
  readonly translations?: Translations<CommandTranslation<Options>>;
  readonly guards?: Guards;
  readonly cooldown?: Cooldown;
  readonly autocomplete?: AutocompleteHandlers<Options>;
  readonly modal?: ModalForm;
  readonly defer?: boolean;
  readonly ephemeral?: boolean;
  readonly onError?: SlashLeafConfig<Options, Guards, any>["onError"];
  readonly run?: SlashLeafConfig<Options, Guards, any>["run"];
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
  /** The name and description in other languages. */
  readonly translations?: Translations<Translation>;
  /** The group's subcommands. */
  readonly commands: readonly AnySlashCommandDefinition[];
}

/** Any slash command, whatever its options and guards. */
export type AnySlashCommandDefinition = SlashCommandDefinition<any, any>;

/** The type of {@link command}. */
export interface CommandFactory {
  /**
   * Defines a slash command or subcommand, or a command that holds subcommands.
   *
   * @param config - The command's name, description, options and handler. To hold subcommands, set
   * `commands` or `groups` instead of a handler.
   * @returns The command, for a module's `commands`.
   * @throws Error if the name is empty, or if there's no handler and no subcommands.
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
  <
    const Options extends OptionMap = Record<never, never>,
    const Guards extends readonly AnyGuard[] | undefined = undefined,
    const Fields extends FieldMap | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards, Fields> | SlashRootConfig,
  ): SlashCommandDefinition<Options, Guards>;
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
    const Fields extends FieldMap | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards, Fields> | SlashRootConfig,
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
  Fields extends CommandFields,
>
  extends CommandSettings, WithModal<Fields> {
  /** The name shown in the **Apps** menu, up to 32 characters. */
  name: string;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
  /**
   * How long people wait after using this, such as `"10m"`, or an object to change who waits and
   * what they see. It doesn't count if a guard says no or something throws.
   *
   * @defaultValue No cooldown.
   */
  cooldown?: Cooldown;
  /**
   * Acknowledges the command after guards pass and before `run`, for work that takes over three
   * seconds.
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
    context: HandlerContext<Interaction | Answered<Interaction, Fields>> &
      FailedFormContext<Fields> & {
        target: InteractionTarget<Interaction>;
        /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
        error: Error;
      },
  ) => ComponentResponse | Promise<ComponentResponse>;
  /** Handles the command and returns its reply. `target` is the selected user or message. */
  run(
    context: HandlerContext<Answered<Interaction, Fields>> &
      GuardedContext<Guards> &
      FormContext<Fields> & { target: InteractionTarget<Interaction> },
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
> extends ContextCommandConfig<Interaction, Guards, any> {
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
export function userCommand<
  const Guards extends readonly AnyGuard[] | undefined = undefined,
  const Fields extends FieldMap | undefined = undefined,
>(
  config: ContextCommandConfig<UserContextMenuCommandInteraction, Guards, Fields>,
): UserCommandDefinition<Guards> {
  return { ...config, commandKind: "user" } as UserCommandDefinition<Guards>;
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
export function messageCommand<
  const Guards extends readonly AnyGuard[] | undefined = undefined,
  const Fields extends FieldMap | undefined = undefined,
>(
  config: ContextCommandConfig<MessageContextMenuCommandInteraction, Guards, Fields>,
): MessageCommandDefinition<Guards> {
  return { ...config, commandKind: "message" } as MessageCommandDefinition<Guards>;
}

/** Any command that a module accepts. */
export type AnyCommandDefinition =
  | AnySlashCommandDefinition
  | UserCommandDefinition<any>
  | MessageCommandDefinition<any>;

function validateName(name: string, kind: string): void {
  if (!name.length) throw new Error(`${kind} name cannot be empty`);
}
