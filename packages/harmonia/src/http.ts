import {
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
  InteractionResponseType,
  InteractionType,
  type APIInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type {
  Availability,
  HttpCommand,
  InstallationContext,
  InteractionContext,
} from "./http-commands.js";
import type { HttpComponent } from "./http-components.js";
import type { GuardCheck } from "./http-guards.js";
import type { HandlerContext, HttpEnv } from "./http-handlers.js";
import type { HttpResult } from "./http-replies.js";
import type { ViewDefinition, ViewHandle } from "./integrations.js";
import { CommandRegistry, type CommandAvailability } from "./internal/command-registry.js";
import type { Send } from "./internal/discord-request.js";
import { verifyRequest } from "./internal/discord-signature.js";
import { dispatch, type HttpApp, type RegisteredComponent } from "./internal/http-dispatch.js";
import { createResponder } from "./internal/http-responder.js";
import { createHttpViews } from "./internal/http-views.js";
import { serializeSlash } from "./internal/serialize-command.js";
import { isPrimitive } from "./internal/values.js";
import { createLoggerFactory, type Log, type LoggerFactory } from "./logger.js";
import type { StateStore } from "./store.js";

export {
  command,
  messageCommand,
  userCommand,
  type AutocompleteChoices,
  type AutocompleteContext,
  type Availability,
  type CommandContext,
  type CommandFactory,
  type CommandGroup,
  type HttpCommand,
  type InstallationContext,
  type InteractionContext,
  type MessageCommand,
  type MessageContext,
  type SlashCommand,
  type SlashContext,
  type UserCommand,
  type UserContext,
} from "./http-commands.js";
export { option, type HttpOptionMap } from "./http-options.js";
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
export { field, type HttpFieldMap } from "./http-fields.js";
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
export type { ErrorLog, Log, Logger, LoggerFactory } from "./logger.js";
export type { AtomicStateStore, StateStore } from "./store.js";

/** What a module's or app's `onError` receives. */
export interface HttpErrorContext {
  /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
  error: Error;
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Discord's interaction payload. */
  interaction: HandlerContext["interaction"];
  /** Logs like the handler's own `log`. */
  log: Log;
  /**
   * The module that has the command or component. Missing if that was passed to `createHandler()`
   * directly, or if its saved data couldn't be loaded.
   */
  module?: HttpModule;
}

/** Returns the reply for an error. If it returns nothing, the next handler runs. */
export type HttpErrorHandler = (
  context: HttpErrorContext,
) => HttpResult | void | Promise<HttpResult | void>;

/** Commands, components and views that belong together. */
export interface HttpModule {
  /** The name in log messages. It doesn't change command names or component IDs. */
  readonly name?: string;
  /** Commands to register. */
  readonly commands?: readonly HttpCommand[];
  /** Buttons, select menus and modals to register. */
  readonly components?: readonly HttpComponent[];
  /** Durable views to register. */
  readonly views?: readonly ViewDefinition[];
  /** Checks that run before every command and component in the module, and before their guards. */
  readonly guards?: readonly GuardCheck<HandlerContext>[];
  /** Handles errors that a command's or component's own `onError` doesn't. */
  readonly onError?: HttpErrorHandler;
}

/**
 * Groups commands, components and views.
 *
 * @param module - The definitions, plus guards and an error handler that apply to all of them.
 * @returns The module, for the handler's `modules`.
 */
export function defineModule<const Module extends HttpModule>(module: Module): Module {
  return module;
}

/**
 * Options for {@link createHandler}. `install` and `contexts` are defaults for every command, and
 * `guards` run before everything.
 */
export interface HttpConfig extends Availability, Omit<HttpModule, "name"> {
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
   * Creates the loggers.
   *
   * @defaultValue Prints everything except `debug` to the console.
   */
  readonly logger?: LoggerFactory;
  /** Handles errors that no command, component or module handled. */
  readonly onError?: HttpErrorHandler;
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
  /**
   * Checks a request's signature and answers it.
   *
   * @param request - Discord's request, with an unread body.
   * @param env - The Worker's `env`. Leave it out on your own server.
   * @param ctx - The Worker's context. Leave it out on your own server.
   */
  fetch(request: Request, env?: HttpEnv, ctx?: HttpExecutionContext): Promise<Response>;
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
  return serializeSlash(command);
}

function register(config: HttpConfig): HttpApp {
  const { guards: appGuards = [], modules = [] } = config;
  const commands: HttpApp["commands"] = new CommandRegistry();
  const components = new Map<string, RegisteredComponent>();
  const views = new Map<string, ViewDefinition>();
  for (const module of [undefined, ...modules]) {
    const source = module ?? config;
    const registration = { module, guards: [...appGuards, ...(module?.guards ?? [])] };
    for (const command of source.commands ?? []) {
      const { commandKind, name } = command;
      const where = availability(command, config);
      commands.add({ definition: { commandKind, name, command, ...registration, ...where } });
    }
    for (const definition of source.components ?? []) {
      if (components.has(definition.id)) throw new Error(`Duplicate component: ${definition.id}`);
      components.set(definition.id, { definition, ...registration });
    }
    for (const view of source.views ?? []) {
      if (views.has(view.id)) throw new Error(`Duplicate view: ${view.id}`);
      views.set(view.id, view);
    }
  }
  if (!config.state && (components.size || views.size || config.resident))
    throw new Error("Set `state` in createHandler to use components and views");
  return { config, commands, components, views, logger: createLoggerFactory(config.logger) };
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
  const views = createHttpViews(config, app.views, app.logger);

  return {
    async fetch(request, env = {} as HttpEnv, ctx) {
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
      const task = dispatch(app, views, interaction, env, responder);
      ctx?.waitUntil(task);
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
