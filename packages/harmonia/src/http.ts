import {
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
  InteractionResponseType,
  InteractionType,
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteraction,
  type APIApplicationCommandOption,
  type APIApplicationCommandOptionChoice,
  type APIChatInputApplicationCommandInteractionData,
  type APIInteraction,
  type APIMessage,
  type APIUser,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { HttpComponent } from "./http-components.js";
import type { GuardCheck } from "./http-guards.js";
import type { Handler, HandlerContext, HttpEnv } from "./http-handlers.js";
import type { ViewDefinition, ViewHandle } from "./integrations.js";
import { CommandRegistry, type CommandAvailability } from "./internal/command-registry.js";
import type { Send } from "./internal/discord-request.js";
import { verifyRequest } from "./internal/discord-signature.js";
import { dispatch, type HttpApp, type RegisteredComponent } from "./internal/http-dispatch.js";
import { createResponder } from "./internal/http-responder.js";
import { createHttpViews } from "./internal/http-views.js";
import { isPrimitive } from "./internal/values.js";
import type { StateStore } from "./store.js";

export {
  button,
  channelSelect,
  mentionableSelect,
  modal,
  roleSelect,
  stringSelect,
  userSelect,
  type ComponentContext,
  type HttpComponent,
} from "./http-components.js";
export { field } from "./fields.js";
export {
  allow,
  deny,
  guard,
  type GuardAllow,
  type GuardCheck,
  type GuardDeny,
  type GuardExtensions,
  type GuardFactory,
  type GuardResult,
  type HttpGuard,
} from "./http-guards.js";
export type { HandlerContext, HttpEnv, HttpOwner, Register } from "./http-handlers.js";
export {
  ephemeral,
  type EphemeralReply,
  type HttpComponentsReply,
  type HttpFile,
  type HttpMessage,
  type HttpReply,
  type HttpResult,
} from "./http-replies.js";
export type { AtomicStateStore, StateStore } from "./store.js";

/** What a command's guards, `run` and `onError` receive. */
export interface CommandContext extends HandlerContext {
  interaction: APIApplicationCommandInteraction;
}

/** The context of a message command. */
export interface MessageContext extends CommandContext {
  /** The message the command was used on. */
  target: APIMessage;
}

/** The context of a user command. */
export interface UserContext extends CommandContext {
  /** The user the command was used on. */
  target: APIUser;
}

/** The context of a slash command. */
export interface SlashContext extends CommandContext {
  /** The options as Discord sent them. */
  options: NonNullable<APIChatInputApplicationCommandInteractionData["options"]>;
}

/** Where an app can be installed: Discord's installation contexts. */
export type InstallationContext = "guild" | "user";

/** Where a command can be used: Discord's interaction contexts. */
export type InteractionContext = "guild" | "botDM" | "privateChannel";

/** Where a command is available. */
export interface Availability {
  /**
   * Where the app must be installed for the command to appear.
   *
   * @defaultValue The installation contexts set for the app in the developer portal.
   */
  readonly install?: InstallationContext | readonly InstallationContext[];
  /**
   * Where the command can be used.
   *
   * @defaultValue Every context when `install` includes `"user"`, otherwise Discord's default.
   */
  readonly contexts?: readonly InteractionContext[];
}

interface CommandConfig<Context, Guards> extends Availability, Handler<Context, Guards> {
  /** The name shown in Discord. */
  readonly name: string;
}

/** The options a user has filled in so far, as Discord sent them. */
export type AutocompleteOptions = APIApplicationCommandAutocompleteInteraction["data"]["options"];

/** What an autocomplete handler receives. */
export interface AutocompleteContext {
  env: HttpEnv;
  interaction: APIApplicationCommandAutocompleteInteraction;
  /** What the user has typed. */
  value: string | number;
  options: AutocompleteOptions;
}

export type AutocompleteChoices = readonly APIApplicationCommandOptionChoice[];

interface SlashCommandConfig<Guards> extends CommandConfig<SlashContext, Guards> {
  /** The description shown in Discord, 1 to 100 characters. */
  readonly description: string;
  /** Discord's option definitions. */
  readonly options?: readonly APIApplicationCommandOption[];
  /** Suggests up to 25 choices while the user types, by option name. */
  readonly autocomplete?: Readonly<
    Record<
      string,
      (context: AutocompleteContext) => AutocompleteChoices | Promise<AutocompleteChoices>
    >
  >;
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

/** A slash command. Create one with {@link command}. */
export interface SlashCommand extends SlashCommandConfig<readonly GuardCheck<SlashContext>[]> {
  readonly commandKind: "slash";
}

/** A command for {@link createHandler}. */
export type HttpCommand = MessageCommand | UserCommand | SlashCommand;

/**
 * Defines a command in a message's **Apps** menu.
 *
 * @param config - The command. Its context's `target` is the message.
 * @returns The command, for {@link createHandler}.
 */
export function messageCommand<const Guards extends readonly GuardCheck<MessageContext>[]>(
  config: CommandConfig<MessageContext, Guards>,
): MessageCommand {
  return { ...config, commandKind: "message" };
}

/**
 * Defines a command in a user's **Apps** menu.
 *
 * @param config - The command. Its context's `target` is the user.
 * @returns The command, for {@link createHandler}.
 */
export function userCommand<const Guards extends readonly GuardCheck<UserContext>[]>(
  config: CommandConfig<UserContext, Guards>,
): UserCommand {
  return { ...config, commandKind: "user" };
}

/**
 * Defines a slash command.
 *
 * @param config - The command. Its context's `options` are Discord's option payloads.
 * @returns The command, for {@link createHandler}.
 */
export function command<const Guards extends readonly GuardCheck<SlashContext>[]>(
  config: SlashCommandConfig<Guards>,
): SlashCommand {
  return { ...config, commandKind: "slash" };
}

/** Commands, components and views to register together. */
export interface HttpModule {
  readonly commands?: readonly HttpCommand[];
  /** Buttons, select menus and modals. */
  readonly components?: readonly HttpComponent[];
  /** Views that can be restored, such as Solid's `durable()`. */
  readonly views?: readonly ViewDefinition[];
  /** Checks that run before the guards of each command and component. */
  readonly guards?: readonly GuardCheck<HandlerContext>[];
}

/**
 * Groups related commands, components and views.
 *
 * @param module - The definitions, and guards that apply to all of them.
 * @returns The module, for `modules`.
 */
export function defineModule<const Module extends HttpModule>(module: Module): Module {
  return module;
}

/**
 * Options for {@link createHandler}. `install` and `contexts` apply to commands that don't set
 * them. `guards` also apply to every module.
 */
export interface HttpConfig extends Availability, HttpModule {
  /** Discord's hex public key, or a function that reads it from `env`. */
  readonly publicKey: string | ((env: HttpEnv) => string);
  readonly modules?: readonly HttpModule[];
  /**
   * Stores components and views, or a function that creates the store from `env`. Required to use
   * them. Durable views also need the store's `compareAndSet`.
   */
  readonly state?: StateStore | ((env: HttpEnv) => StateStore);
  /**
   * The bot token, or a function that reads it from `env`. Only needed to edit views without an
   * interaction.
   */
  readonly token?: string | ((env: HttpEnv) => string);
  /**
   * Keeps views in memory between requests, which live views need. Use it only when one
   * long-running process receives every request.
   *
   * @defaultValue false
   */
  readonly resident?: boolean;
  /**
   * Called when a durable view's idle deadline moves. Arrange for `views.wake(env, id)` to run at
   * `deadline`, in Unix milliseconds. Without it, idle views expire on their next click.
   */
  readonly schedule?: (id: string, deadline: number, env: HttpEnv) => void | Promise<void>;
  /**
   * Receives every error from guards, `run`, `onError` and reply delivery. `error` is the thrown
   * value, or an `Error` with it as `cause` if it isn't one. `command` is the command's name or
   * the component's or view's ID. `interactionId` is missing when a view fails outside an
   * interaction.
   */
  readonly onError?: (event: { error: Error; interactionId?: string; command: string }) => void;
  /** Replaces the global `fetch` used to call Discord. */
  readonly fetch?: Send;
}

/** The part of a Worker's execution context that a handler uses. */
export interface HttpExecutionContext {
  waitUntil(task: Promise<void>): void;
}

/** What {@link createHandler} returns. */
export interface HttpHandler {
  /** Verifies and answers a request from Discord. */
  fetch(request: Request, env: HttpEnv, ctx: HttpExecutionContext): Promise<Response>;
  /** The command definitions, for `deployCommands`. */
  commandData(): RESTPostAPIApplicationCommandsJSONBody[];
  /** Reaches durable views outside an interaction, such as from a queue or an alarm. */
  readonly views: {
    /**
     * Loads a durable view and closes it after `run`.
     *
     * @param env - The `env` for `state` and `token`.
     * @param definition - The registered definition.
     * @param id - The `id` of the handle that `mount()` returned.
     * @param run - Reads or updates the view.
     * @returns `false` if the view has ended or expired.
     *
     * @example
     * ```ts
     * await app.views.with(env, order, id, (view) =>
     *   view.setState((draft) => {
     *     draft.status = "shipped";
     *   }),
     * );
     * ```
     */
    with<Definition extends ViewDefinition>(
      env: HttpEnv,
      definition: Definition,
      id: string,
      run: (handle: ViewHandle<Definition>) => void | Promise<void>,
    ): Promise<boolean>;
    /** Expires a view that `schedule` asked to wake, unless it was used in the meantime. */
    wake(env: HttpEnv, id: string): Promise<void>;
  };
  /** Closes the views a resident handler keeps in memory. */
  detach(): Promise<void>;
}

const installationTypes = {
  guild: ApplicationIntegrationType.GuildInstall,
  user: ApplicationIntegrationType.UserInstall,
} satisfies Record<InstallationContext, ApplicationIntegrationType>;

const interactionContexts = {
  guild: InteractionContextType.Guild,
  botDM: InteractionContextType.BotDM,
  privateChannel: InteractionContextType.PrivateChannel,
} satisfies Record<InteractionContext, InteractionContextType>;

const everyContext: readonly InteractionContext[] = ["guild", "botDM", "privateChannel"];

function availability(command: Availability, defaults: Availability): CommandAvailability {
  const install = command.install ?? defaults.install;
  const installs = install === undefined ? undefined : [install].flat();
  const contexts =
    command.contexts ??
    defaults.contexts ??
    (installs?.includes("user") ? everyContext : undefined);
  return {
    integrationTypes: installs?.map((name) => installationTypes[name]),
    contexts: contexts?.map((name) => interactionContexts[name]),
  };
}

function serialize(command: HttpCommand): RESTPostAPIApplicationCommandsJSONBody {
  const { name } = command;
  if (command.commandKind === "message") return { name, type: ApplicationCommandType.Message };
  if (command.commandKind === "user") return { name, type: ApplicationCommandType.User };
  const { description, options = [], autocomplete = {} } = command;
  return {
    name,
    type: ApplicationCommandType.ChatInput,
    description,
    options: options.map((option) => withAutocomplete(option, new Set(Object.keys(autocomplete)))),
  };
}

function withAutocomplete(
  option: APIApplicationCommandOption,
  names: ReadonlySet<string>,
): APIApplicationCommandOption {
  if ("options" in option && option.options) {
    const options = option.options.map((child) => withAutocomplete(child, names));
    return { ...option, options } as APIApplicationCommandOption;
  }
  if (!names.has(option.name)) return option;
  return { ...option, autocomplete: true } as APIApplicationCommandOption;
}

function optionNames(options: readonly APIApplicationCommandOption[] = []): string[] {
  return options.flatMap((option) =>
    "options" in option ? optionNames(option.options) : option.name,
  );
}

function checkAutocomplete({ name, options, autocomplete = {} }: SlashCommand) {
  const names = optionNames(options);
  const unknown = Object.keys(autocomplete).find((option) => !names.includes(option));
  if (unknown) throw new Error(`${name} has no option named ${unknown} to autocomplete`);
}

function register(config: HttpConfig): HttpApp {
  const commands: HttpApp["commands"] = new CommandRegistry();
  const components = new Map<string, RegisteredComponent>();
  const views = new Map<string, ViewDefinition>();
  for (const module of [config, ...(config.modules ?? [])]) {
    const guards = module === config ? config.guards : both(config.guards, module.guards);
    for (const command of module.commands ?? []) {
      if (command.commandKind === "slash") checkAutocomplete(command);
      const { commandKind, name } = command;
      const definition = { commandKind, name, command, guards, ...availability(command, config) };
      commands.add({ definition });
    }
    for (const definition of module.components ?? []) {
      if (components.has(definition.id)) throw new Error(`Duplicate component: ${definition.id}`);
      components.set(definition.id, { definition, guards });
    }
    for (const view of module.views ?? []) {
      if (views.has(view.id)) throw new Error(`Duplicate view: ${view.id}`);
      views.set(view.id, view);
    }
  }
  if (!config.state && (components.size || views.size || config.resident))
    throw new Error("Set `state` in createHandler to use components and views");
  return { config, commands, components, views };
}

type Checks = HttpModule["guards"];

function both(first: Checks = [], second: Checks = []) {
  return [...first, ...second];
}

/**
 * Creates a Fetch handler for Discord interactions.
 *
 * @param config - The commands, components, views and handler options.
 * @returns `fetch(request, env, ctx)` to answer interactions, `commandData()` for `deployCommands`,
 * and `views` to update durable views from other code.
 *
 * @example
 * ```ts
 * export default createHandler({
 *   publicKey: (env) => env.DISCORD_PUBLIC_KEY,
 *   state: (env) => new MyStore(env.DB),
 *   modules: [orders],
 * });
 * ```
 */
export function createHandler(config: HttpConfig): HttpHandler {
  const app = register(config);
  const views = createHttpViews(config, app.views);

  return {
    async fetch(request, env, ctx) {
      if (request.method !== "POST")
        return new Response(null, { status: 405, headers: { Allow: "POST" } });
      const key = isPrimitive(config.publicKey, "string")
        ? config.publicKey
        : config.publicKey(env);
      const body = await verifyRequest(request, key);
      if (!body) return new Response(null, { status: 401 });

      const interaction = parseInteraction(body);
      if (!interaction) return new Response(null, { status: 400 });
      if (interaction.type === InteractionType.Ping)
        return Response.json({ type: InteractionResponseType.Pong });
      const responder = createResponder(interaction, config.fetch ?? fetch);
      ctx.waitUntil(dispatch(app, views, interaction, env, responder));
      return responder.response;
    },
    commandData: () => app.commands.serialize(({ command }) => serialize(command)),
    views,
    detach: views.detach,
  };
}

function parseInteraction(body: Uint8Array): APIInteraction | undefined {
  let interaction: APIInteraction | null;
  try {
    interaction = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
  if (interaction?.type === InteractionType.Ping) return interaction;
  if (!interaction?.data || !interaction.application_id || !interaction.token || !interaction.id)
    return undefined;
  return interaction;
}
