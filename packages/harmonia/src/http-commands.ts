import {
  ApplicationCommandOptionType,
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteraction,
  type APIApplicationCommandInteractionDataBasicOption,
  type APIApplicationCommandInteractionDataOption,
  type APIApplicationCommandOptionChoice,
  type APIMessage,
  type APIUser,
} from "discord-api-types/v10";
import type { GuardCheck } from "./http-guards.js";
import type { Handler, HandlerContext, HttpEnv } from "./http-handlers.js";
import type { HttpOptionMap } from "./http-options.js";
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

/** Where an app is installed: in a server or on a user's account. */
export type InstallationContext = "guild" | "user";

/** Where a command runs: in a server, in a DM with the bot, or in another DM. */
export type InteractionContext = "guild" | "botDM" | "privateChannel";

/** Who can see a command, and where. */
export interface Availability {
  /**
   * Where the app must be installed for the command to appear.
   *
   * @defaultValue The app's installation settings in the developer portal.
   */
  readonly install?: InstallationContext | readonly InstallationContext[];
  /**
   * Where the command can be used.
   *
   * @defaultValue Everywhere if `install` includes `"user"`, otherwise Discord's default.
   */
  readonly contexts?: readonly InteractionContext[];
}

interface CommandConfig<Context, Guards> extends Availability, Handler<Context, Guards> {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
}

/** What an autocomplete function receives. */
export interface AutocompleteContext<Options extends HttpOptionMap = HttpOptionMap> {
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

interface SlashCommandConfig<Options extends HttpOptionMap, Guards> extends CommandConfig<
  SlashContext<OptionValues<Options>>,
  Guards
> {
  /** The description shown in Discord, up to 100 characters. */
  readonly description: string;
  /** The command's options. Each key names the value in `run`'s `options`. */
  readonly options?: Options;
  /** Suggests up to 25 choices while the user types, by option key. Guards don't run first. */
  readonly autocomplete?: AutocompleteHandlers<Options>;
  readonly commands?: never;
  readonly groups?: never;
}

interface SlashRootConfig extends Availability {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
  /** The command's description, up to 100 characters. Discord doesn't show it for subcommands. */
  readonly description: string;
  /** Subcommands, such as `/config show`. */
  readonly commands?: readonly SlashCommand[];
  /** Groups of subcommands, such as `/config roles add`. Create them with `command.group()`. */
  readonly groups?: readonly CommandGroup[];
  readonly run?: never;
}

type CommandDefinition<Context> = CommandConfig<Context, readonly GuardCheck<Context>[]>;

/** A message command. Create one with {@link messageCommand}. */
export interface MessageCommand extends CommandDefinition<MessageContext> {
  readonly commandKind: "message";
}

/** A user command. Create one with {@link userCommand}. */
export interface UserCommand extends CommandDefinition<UserContext> {
  readonly commandKind: "user";
}

/** A slash command or subcommand. Create one with {@link command}. */
export interface SlashCommand extends Availability {
  readonly commandKind: "slash";
  readonly name: string;
  readonly description: string;
  readonly options?: HttpOptionMap;
  readonly commands?: readonly SlashCommand[];
  readonly groups?: readonly CommandGroup[];
  /** Handles the command, unless it only holds subcommands. */
  readonly run?: SlashHandler["run"];
}

/** A slash command or subcommand that can run. */
interface SlashHandler extends CommandDefinition<SlashContext> {
  readonly options?: HttpOptionMap;
  readonly autocomplete?: Readonly<
    Record<
      string,
      (context: AutocompleteContext) => AutocompleteChoices | Promise<AutocompleteChoices>
    >
  >;
}

/** A group of subcommands. Create one with `command.group()`. */
export interface CommandGroup {
  /** The name shown in Discord, up to 32 characters. */
  readonly name: string;
  /** The group's description, up to 100 characters. */
  readonly description: string;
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
export function messageCommand<const Guards extends readonly GuardCheck<MessageContext>[]>(
  config: CommandConfig<MessageContext, Guards>,
): MessageCommand {
  return { ...config, commandKind: "message" };
}

/**
 * Defines a command in a user's **Apps** menu.
 *
 * @param config - The command's name and handler. The handler's `target` is the user.
 * @returns The command, for `commands`.
 */
export function userCommand<const Guards extends readonly GuardCheck<UserContext>[]>(
  config: CommandConfig<UserContext, Guards>,
): UserCommand {
  return { ...config, commandKind: "user" };
}

/** The type of {@link command}. */
export interface CommandFactory {
  /**
   * Defines a slash command or subcommand.
   *
   * @param config - The command's name, description, options and handler.
   * @returns The command, for `commands`.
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
  >(
    config: SlashCommandConfig<Options, Guards>,
  ): SlashCommand;
  /**
   * Defines a slash command that holds subcommands.
   *
   * @param config - The command's name, description, subcommands and groups.
   * @returns The command, for `commands`.
   * @throws Error if there are no subcommands or groups.
   */
  (config: SlashRootConfig): SlashCommand;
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

type SentOption = APIApplicationCommandInteractionDataOption;
type BasicOption = APIApplicationCommandInteractionDataBasicOption;

/** The slash command or subcommand that an interaction is for. */
export interface SlashRoute {
  /** Its full name, such as `config roles add`. */
  readonly path: string;
  readonly handler: SlashHandler;
  /** The options sent to it. */
  readonly options: readonly BasicOption[];
}

type Branch = Partial<Pick<SlashCommand, "commands" | "groups" | "run">> & { name: string };

/** Follows the subcommands in an interaction to the one that handles it. */
export function findRoute(
  command: Branch,
  sent: readonly SentOption[] = [],
  path = command.name,
): SlashRoute | undefined {
  const [first] = sent;
  if (first?.type === ApplicationCommandOptionType.SubcommandGroup) return follow(command.groups);
  if (first?.type === ApplicationCommandOptionType.Subcommand) return follow(command.commands);
  if (!command.run) return undefined;
  return { path, handler: command as SlashHandler, options: sent as readonly BasicOption[] };

  function follow(children: readonly Branch[] = []) {
    const child = children.find(({ name }) => name === first?.name);
    const options = first && "options" in first ? first.options : [];
    return child && findRoute(child, options, `${path} ${child.name}`);
  }
}
