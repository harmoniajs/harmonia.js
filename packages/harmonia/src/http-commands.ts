import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteraction,
  APIApplicationCommandOptionChoice,
  APIMessage,
  APIUser,
} from "discord-api-types/v10";
import type {
  CommandSettings,
  CommandTranslation,
  Translation,
  Translations,
} from "./command-settings.js";
import type { BotContext } from "./http-bot.js";
import type { HttpFieldMap } from "./http-fields.js";
import type { GuardCheck } from "./http-guards.js";
import type { Handler, HandlerContext, HttpEnv, WithModal } from "./http-handlers.js";
import type { HttpOptionMap } from "./http-options.js";
import type { HttpResult } from "./http-replies.js";
import type {
  AutocompleteKey,
  AutocompleteOptionValues,
  AutocompleteValue,
  OptionValues,
} from "./option-descriptor.js";

/** What every command handler receives. */
export interface CommandContext extends HandlerContext {
  /** Discord's interaction payload. */
  interaction: APIApplicationCommandInteraction;
}

/** What a message command receives. */
export interface MessageContext extends CommandContext {
  /** The selected message. */
  target: APIMessage;
}

/** What a user command receives. */
export interface UserContext extends CommandContext {
  /** The selected user. */
  target: APIUser;
}

/** What a slash command receives. */
export interface SlashContext<Options = Record<string, unknown>> extends CommandContext {
  /** The options the user filled in, by handler key. */
  options: Options;
}

interface CommandConfig<Context, Guards, Fields extends HttpFieldMap | undefined>
  extends CommandSettings, Handler<Context, Guards, Fields, HttpResult>, WithModal<Fields> {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
}

/** What an autocomplete function receives. */
export interface AutocompleteContext<
  Options extends HttpOptionMap = HttpOptionMap,
> extends BotContext {
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Discord's interaction payload. */
  interaction: APIApplicationCommandAutocompleteInteraction;
  /** What the user has typed, as text even for numbers. */
  value: string;
  /** The options filled in so far. Users, roles, channels and attachments are IDs. */
  options: AutocompleteOptionValues<Options>;
}

/** Suggestions in Discord's format: a `name` to show and a `value` to submit. */
export type AutocompleteChoices<Value extends string | number = string | number> =
  readonly APIApplicationCommandOptionChoice<Value>[];

type AutocompleteHandlers<Options extends HttpOptionMap> = {
  readonly [Key in AutocompleteKey<Options>]?: (
    context: AutocompleteContext<Options>,
  ) =>
    | AutocompleteChoices<AutocompleteValue<Options[Key]>>
    | Promise<AutocompleteChoices<AutocompleteValue<Options[Key]>>>;
};

interface SlashCommandConfig<
  Options extends HttpOptionMap,
  Guards,
  Fields extends HttpFieldMap | undefined,
> extends CommandConfig<SlashContext<OptionValues<Options>>, Guards, Fields> {
  /** The description shown in Discord, up to 100 characters. */
  readonly description: string;
  /** The command's options. Each key names the value in `run`'s `options`. */
  readonly options?: Options;
  /** The name, description and options in other languages. */
  readonly translations?: Translations<CommandTranslation<NoInfer<Options>>>;
  /** Suggests up to 25 choices while the user types, by option key. Guards don't run first. */
  readonly autocomplete?: AutocompleteHandlers<Options>;
  readonly commands?: never;
  readonly groups?: never;
}

interface SlashRootSettings extends CommandSettings {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
  /** The command's description, up to 100 characters. Discord doesn't show it for subcommands. */
  readonly description: string;
  /** The name and description in other languages. Subcommands have their own. */
  readonly translations?: Translations<Translation>;
  /** Subcommands, such as `/config show`. */
  readonly commands?: readonly SlashCommand[];
  /** Groups of subcommands, such as `/config roles add`. Create them with `command.group()`. */
  readonly groups?: readonly CommandGroup[];
  readonly modal?: never;
  readonly run?: never;
}

/** A slash command that only holds subcommands. */
type SlashRootConfig = SlashRootSettings &
  ({ readonly commands: readonly SlashCommand[] } | { readonly groups: readonly CommandGroup[] });

type CommandDefinition<Context> = CommandConfig<Context, readonly GuardCheck<Context>[], any>;

/** A message command. Create one with {@link messageCommand}. */
export interface MessageCommand extends CommandDefinition<MessageContext> {
  readonly commandKind: "message";
}

/** A user command. Create one with {@link userCommand}. */
export interface UserCommand extends CommandDefinition<UserContext> {
  readonly commandKind: "user";
}

/** A slash command or subcommand. Create one with {@link command}. */
export interface SlashCommand extends Partial<CommandDefinition<SlashContext>> {
  readonly commandKind: "slash";
  readonly name: string;
  readonly description: string;
  readonly options?: HttpOptionMap;
  readonly translations?: Translations<CommandTranslation>;
  readonly autocomplete?: Readonly<
    Record<
      string,
      (context: AutocompleteContext) => AutocompleteChoices | Promise<AutocompleteChoices>
    >
  >;
  readonly commands?: readonly SlashCommand[];
  readonly groups?: readonly CommandGroup[];
}

/** A group of subcommands. Create one with `command.group()`. */
export interface CommandGroup {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
  /** The group's description, up to 100 characters. */
  readonly description: string;
  /** The name and description in other languages. */
  readonly translations?: Translations<Translation>;
  /** The group's subcommands. */
  readonly commands: readonly SlashCommand[];
}

/** A command for `createHandler()`. */
export type HttpCommand = MessageCommand | UserCommand | SlashCommand;

/**
 * Defines a command in a message's **Apps** menu.
 *
 * @param config - The command's name and handler. The handler's `target` is the message.
 * @returns The command, for `commands`.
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
  const Guards extends readonly GuardCheck<MessageContext>[],
  const Fields extends HttpFieldMap | undefined = undefined,
>(config: CommandConfig<MessageContext, Guards, Fields>): MessageCommand {
  return { ...config, commandKind: "message" } as MessageCommand;
}

/**
 * Defines a command in a user's **Apps** menu.
 *
 * @param config - The command's name and handler. The handler's `target` is the user.
 * @returns The command, for `commands`.
 */
export function userCommand<
  const Guards extends readonly GuardCheck<UserContext>[],
  const Fields extends HttpFieldMap | undefined = undefined,
>(config: CommandConfig<UserContext, Guards, Fields>): UserCommand {
  return { ...config, commandKind: "user" } as UserCommand;
}

/** The type of {@link command}. */
export interface CommandFactory {
  /**
   * Defines a slash command or subcommand, or a command that holds subcommands.
   *
   * @param config - The command's name, description, options and handler. To hold subcommands, set
   * `commands` or `groups` instead of a handler.
   * @returns The command, for `commands`.
   * @throws Error if there's no handler and no subcommands.
   *
   * @example
   * ```ts
   * const roll = command({
   *   name: "roll",
   *   description: "Roll a die",
   *   options: { sides: option.integer("How many sides", { minValue: 2 }).default(6) },
   *   run: ({ options }) => `You rolled ${1 + Math.floor(Math.random() * options.sides)}.`,
   * });
   * ```
   */
  <
    const Options extends HttpOptionMap = Record<never, never>,
    const Guards extends readonly GuardCheck<SlashContext<OptionValues<Options>>>[] =
      readonly GuardCheck<SlashContext<OptionValues<Options>>>[],
    const Fields extends HttpFieldMap | undefined = undefined,
  >(
    config: SlashCommandConfig<Options, Guards, Fields> | SlashRootConfig,
  ): SlashCommand;
  /**
   * Groups subcommands under a shared name, such as `roles` in `/config roles add`.
   *
   * @param config - The group's name, description and subcommands.
   * @returns The group, for a command's `groups`.
   */
  group(config: CommandGroup): CommandGroup;
}

/** Defines a slash command, subcommand or subcommand group. */
export const command: CommandFactory = Object.assign(
  (config: object) => {
    const definition = { ...config, commandKind: "slash" } as SlashCommand;
    const { name, run, commands, groups } = definition;
    if (!run && !commands?.length && !groups?.length)
      throw new Error(`Command ${name} must define run, commands or groups`);
    return definition;
  },
  { group: (config: CommandGroup) => config },
);
