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
export interface SlashContext extends CommandContext {
  /** The options as Discord sent them. */
  options: NonNullable<APIChatInputApplicationCommandInteractionData["options"]>;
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

/** The options filled in so far, as Discord sent them. */
export type AutocompleteOptions = APIApplicationCommandAutocompleteInteraction["data"]["options"];

/** What an autocomplete function receives. */
export interface AutocompleteContext {
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Discord's interaction payload. */
  interaction: APIApplicationCommandAutocompleteInteraction;
  /** What the user has typed. */
  value: string | number;
  /** The options filled in so far. */
  options: AutocompleteOptions;
}

/** Suggestions in Discord's format: a `name` to show and a `value` to submit. */
export type AutocompleteChoices = readonly APIApplicationCommandOptionChoice[];

interface SlashCommandConfig<Guards> extends CommandConfig<SlashContext, Guards> {
  /** The description shown in Discord, up to 100 characters. */
  readonly description: string;
  /** The command's options in Discord's format. */
  readonly options?: readonly APIApplicationCommandOption[];
  /** Suggests up to 25 choices while the user types, by option name. Guards don't run first. */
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

/**
 * Defines a slash command.
 *
 * @param config - The command's name, description, options and handler.
 * @returns The command, for `commands`.
 *
 * @example
 * ```ts
 * const roll = command({
 *   name: "roll",
 *   description: "Roll a die",
 *   run: () => `You rolled ${1 + Math.floor(Math.random() * 6)}.`,
 * });
 * ```
 */
export function command<const Guards extends readonly GuardCheck<SlashContext>[]>(
  config: SlashCommandConfig<Guards>,
): SlashCommand {
  return { ...config, commandKind: "slash" };
}

/** Commands, components and views that belong together. */
export interface HttpModule {
  /** Commands to register. */
  readonly commands?: readonly HttpCommand[];
  /** Buttons, select menus and modals to register. */
  readonly components?: readonly HttpComponent[];
  /** Durable views to register. */
  readonly views?: readonly ViewDefinition[];
  /** Checks that run before the guards of every command and component in the module. */
  readonly guards?: readonly GuardCheck<HandlerContext>[];
}

/**
 * Groups commands, components and views.
 *
 * @param module - The definitions, plus guards that apply to all of them.
 * @returns The module, for the handler's `modules`.
 */
export function defineModule<const Module extends HttpModule>(module: Module): Module {
  return module;
}

/**
 * Options for {@link createHandler}. `install` and `contexts` are defaults for every command, and
 * `guards` run before everything.
 */
export interface HttpConfig extends Availability, HttpModule {
  /** The app's public key from the developer portal, or a function that reads it from `env`. */
  readonly publicKey: string | ((env: HttpEnv) => string);
  /** Groups of commands, components and views. */
  readonly modules?: readonly HttpModule[];
  /**
   * Where components and views are saved, or a function that creates the store from `env`. Required
   * if you use either. Durable views need a store with `compareAndSet()`.
   */
  readonly state?: StateStore | ((env: HttpEnv) => StateStore);
  /**
   * The bot token, or a function that reads it from `env`. Only needed to edit views outside an
   * interaction.
   */
  readonly token?: string | ((env: HttpEnv) => string);
  /**
   * Keeps views in memory between requests, which live views need. Only use it if one long-running
   * process gets every request.
   *
   * @defaultValue false
   */
  readonly resident?: boolean;
  /**
   * Called when a view with `idle` is sent or used. Arrange for `views.wake(env, id)` to run at
   * `deadline`, in Unix milliseconds. Without this, idle views end on their next click.
   */
  readonly schedule?: (id: string, deadline: number, env: HttpEnv) => void | Promise<void>;
  /**
   * Receives every error, such as to log it. It can't change the reply.
   *
   * @param event - The `error`, the `command` name or component ID, and the `interactionId` if
   * there was one.
   */
  readonly onError?: (event: { error: Error; interactionId?: string; command: string }) => void;
  /** Replaces the global `fetch` for calls to Discord. */
  readonly fetch?: Send;
}

/** The part of a Worker's `ctx` that the handler uses. */
export interface HttpExecutionContext {
  /** Keeps the process running until the promise settles. */
  waitUntil(task: Promise<void>): void;
}

/** What {@link createHandler} returns. */
export interface HttpHandler {
  /** Checks a request's signature and answers it. */
  fetch(request: Request, env: HttpEnv, ctx: HttpExecutionContext): Promise<Response>;
  /** Converts the commands to Discord's format. `deployCommands()` calls this. */
  commandData(): RESTPostAPIApplicationCommandsJSONBody[];
  /** Reaches durable views outside an interaction, such as from a queue. */
  readonly views: {
    /**
     * Loads a durable view and closes it after `run`.
     *
     * @param env - The `env` that `state` and `token` read from.
     * @param definition - The view's definition, registered in `views`.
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
    /**
     * Ends a view if its idle time is up. Call it when `schedule` asked you to.
     *
     * @param env - The `env` that `state` and `token` read from.
     * @param id - The view's ID.
     */
    wake(env: HttpEnv, id: string): Promise<void>;
  };
  /** Closes the views that a `resident` handler keeps in memory. */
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
 * Creates a Fetch handler that answers Discord's interactions.
 *
 * @param config - The public key, and the commands, components and views to serve.
 * @returns A handler to export from a Worker, or to call from any Fetch server.
 * @throws Error if there are components or views but no `state`.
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
