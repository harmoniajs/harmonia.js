import {
  ApplicationWebhookType,
  InteractionResponseType,
  InteractionType,
  type APIInteraction,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { Api } from "./api.js";
import type { Availability } from "./command-settings.js";
import type { Bot, BotContext } from "./http-bot.js";
import type { HttpCommand } from "./http-commands.js";
import type { HttpComponent } from "./http-components.js";
import type { HttpEvent } from "./http-events.js";
import type { GuardCheck } from "./http-guards.js";
import type { HandlerContext, HttpEnv } from "./http-handlers.js";
import type { Messages } from "./http-messages.js";
import type { HttpResult } from "./http-replies.js";
import type { AnyHttpTask } from "./http-tasks.js";
import type { ViewDefinition, ViewHandle } from "./integrations.js";
import { CommandRegistry } from "./internal/command-registry.js";
import type { Send } from "./internal/discord-request.js";
import { verifyRequest } from "./internal/discord-signature.js";
import {
  dispatch,
  dispatchEvent,
  type HttpApp,
  type RegisteredComponent,
  type RegisteredEvent,
  type Webhook,
} from "./internal/http-dispatch.js";
import { publicKeyFor, storeFor } from "./internal/http-config.js";
import { createHttpIdle } from "./internal/http-idle.js";
import { createResponder } from "./internal/http-responder.js";
import { createHttpTasks } from "./internal/http-tasks.js";
import { createHttpViews } from "./internal/http-views.js";
import { isIdleKey } from "./internal/idle-pages.js";
import { createRunning } from "./internal/running.js";
import { taskId, type RegisteredTask } from "./internal/saved-tasks.js";
import { serializeCommand } from "./internal/serialize-command.js";
import { checkTranslations, translateCommand } from "./internal/translations.js";
import type { LocaleFiles } from "./locale-texts.js";
import { createLoggerFactory, type Log, type LoggerFactory } from "./logger.js";
import type { StateStore } from "./store.js";

export type {
  Availability,
  CommandSettings,
  CommandTranslation,
  InstallationContext,
  InteractionContext,
  OptionTranslation,
  PermissionName,
  Translation,
  Translations,
} from "./command-settings.js";
export {
  command,
  messageCommand,
  userCommand,
  type AutocompleteChoices,
  type AutocompleteContext,
  type CommandContext,
  type CommandFactory,
  type CommandGroup,
  type HttpCommand,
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
export type { ButtonOptions, ComponentOwner } from "./component-settings.js";
export { field, type HttpFieldMap } from "./http-fields.js";
export { pages, type PagesContext } from "./http-pages.js";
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
export type { HandlerContext, HttpEnv, Register } from "./http-handlers.js";
export { event, Events, type EventContext, type EventType, type HttpEvent } from "./http-events.js";
export type {
  Cooldown,
  CooldownContext,
  CooldownReply,
  Messages,
  RefusalContext,
  RefusalReply,
} from "./http-messages.js";
export type { ModalForm } from "./modal-form.js";
export {
  ephemeral,
  type EphemeralReply,
  type HttpComponentsReply,
  type HttpFile,
  type HttpMessage,
  type HttpReply,
  type HttpResult,
} from "./http-replies.js";
export {
  task,
  type AnyHttpTask,
  type HttpTask,
  type HttpTaskConfig,
  type TaskContext,
} from "./http-tasks.js";
export type { CooldownScope, CooldownSettings } from "./cooldown.js";
export type { Duration } from "./duration.js";
export type { ErrorLog, Log, Logger, LoggerFactory } from "./logger.js";
export type {
  JumpForm,
  LoadedPage,
  PageControls,
  PageRequest,
  PagesDefinition,
  PagesOptions,
  PagesResponse,
} from "./page-settings.js";
export type { Api } from "./api.js";
export type { AnyMessage, ThreadOptions } from "./bot-actions.js";
export type { Bot, BotContext } from "./http-bot.js";
export type { Rest, RestFile, RestOptions } from "./rest.js";
export type { MessageTarget, SentMessage } from "./sent-message.js";
export type { AtomicStateStore, StateStore } from "./store.js";
export type { TaskOptions, TaskTime } from "./task-settings.js";

declare module "./integrations.js" {
  interface Runtimes {
    http: {
      interaction: APIMessageComponentInteraction;
      submission: APIModalSubmitInteraction;
      context: BotContext & {
        /** The `env` passed to `fetch`. */
        env: HttpEnv;
      };
    };
  }
}

/** What a module's or app's `onError` receives. */
export interface HttpErrorContext extends BotContext {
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

/** Commands, components, views, tasks and webhook events that belong together. */
export interface HttpModule {
  /** The name in log messages. It doesn't change command names or component IDs. */
  readonly name?: string;
  /** Commands to register. */
  readonly commands?: readonly HttpCommand[];
  /** Buttons, select menus and modals to register. */
  readonly components?: readonly HttpComponent[];
  /** Durable views to register. */
  readonly views?: readonly ViewDefinition[];
  /** Tasks to register, so that they can be scheduled. */
  readonly tasks?: readonly AnyHttpTask[];
  /** Webhook events to handle. Register each type once across the app. */
  readonly events?: readonly HttpEvent[];
  /** Checks that run before every command and component in the module, and before their guards. */
  readonly guards?: readonly GuardCheck<HandlerContext>[];
  /** Handles errors that a command's or component's own `onError` doesn't. */
  readonly onError?: HttpErrorHandler;
}

/**
 * Groups commands, components, views, tasks and webhook events.
 *
 * @param module - The definitions, plus guards and an error handler for interactions.
 * @returns The module, for the handler's `modules`.
 */
export function defineModule<const Module extends HttpModule>(module: Module): Module {
  return module;
}

/**
 * Options for {@link createHandler}. `install` and `contexts` are defaults for every command, and
 * `guards` run before commands and components.
 */
export interface HttpConfig extends Availability, Omit<HttpModule, "name"> {
  /** The app's public key from the developer portal, or a function that reads it from `env`. */
  readonly publicKey: string | ((env: HttpEnv) => string);
  /** Groups of commands, components, views, tasks and webhook events. */
  readonly modules?: readonly HttpModule[];
  /**
   * Where components, views, cooldowns and tasks are saved, or a function that creates the store
   * from `env`. Required if you use any of them. Durable views and tasks need a store with
   * `compareAndSet()`.
   */
  readonly state?: StateStore | ((env: HttpEnv) => StateStore);
  /**
   * The bot token, or a function that reads it from `env`. Only needed for `bot` and `api`,
   * and to edit views outside an interaction.
   */
  readonly token?: string | ((env: HttpEnv) => string);
  /**
   * Keeps views and timers in memory between requests, which live views need. Only use it if one
   * long-running process gets every request. To use tasks, call `attach()` when it starts.
   *
   * @defaultValue false
   */
  readonly resident?: boolean;
  /**
   * Called when a task is scheduled, and when a view or a list with `idle` is sent or used. Arrange
   * for `wake(env, id)` to run at `deadline`, in Unix milliseconds, and again if it fails or the
   * process dies. Without this, tasks can't be scheduled, idle views end on their next click, and
   * lists don't grey out their buttons.
   */
  readonly schedule?: (id: string, deadline: number, env: HttpEnv) => void | Promise<void>;
  /**
   * Creates the loggers.
   *
   * @defaultValue Prints everything except `debug` to the console.
   */
  readonly logger?: LoggerFactory;
  /** Replaces Harmonia's own messages. */
  readonly messages?: Messages;
  /** Translates the commands and modals. Create it with `defineI18n()` from `harmonia.js/i18n`. */
  readonly i18n?: LocaleFiles;
  /** Handles interaction errors that no command, component or module handled. */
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
  /** Converts the commands and their translations to Discord's format, for `deployCommands()`. */
  commandData(): RESTPostAPIApplicationCommandsJSONBody[];
  /**
   * Creates the `api` that handlers receive, for other code.
   *
   * @param env - The `env` that `token` reads from.
   *
   * @example
   * ```ts
   * await app.api(env).guilds.addRoleToMember(guildId, userId, roleId);
   * ```
   */
  api(env?: HttpEnv): Api;
  /**
   * Creates the `bot` that handlers receive, for other code. To change a view that it sent, use
   * `views.with()`.
   *
   * @param env - The `env` that `token` reads from.
   *
   * @example
   * ```ts
   * await app.bot(env).send(channelId, "A new version is out!");
   * ```
   */
  bot(env?: HttpEnv): Bot;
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
  };
  /**
   * Runs a task, or ends a view or a list if its idle time is up. Call it when `schedule` asked you
   * to.
   *
   * @param env - The `env` that handlers receive.
   * @param id - The ID that `schedule` received.
   */
  wake(env: HttpEnv, id: string): Promise<void>;
  /**
   * Starts running tasks if the handler is `resident` and has no `schedule`, and first the ones it
   * missed while it was off. Workers don't need it.
   *
   * @param env - The `env` that tasks receive.
   */
  attach(env?: HttpEnv): Promise<void>;
  /**
   * Stops running tasks and waits up to 8 seconds for the running handlers. Then it closes the views
   * that a `resident` handler keeps in memory. Workers don't need it.
   */
  detach(): Promise<void>;
}

function register(config: HttpConfig): HttpApp {
  const { guards: appGuards = [], modules = [] } = config;
  const commands: HttpApp["commands"] = new CommandRegistry();
  const components = new Map<string, RegisteredComponent>();
  const definitions = new Map<string, ViewDefinition>();
  const tasks = new Map<string, RegisteredTask>();
  const events = new Map<string, RegisteredEvent>();
  for (const module of [undefined, ...modules]) {
    const source = module ?? config;
    const registration = { module, guards: [...appGuards, ...(module?.guards ?? [])] };
    for (const definition of source.commands ?? []) commands.add({ definition, ...registration });
    for (const definition of source.components ?? []) {
      if (components.has(definition.id)) throw new Error(`Duplicate component: ${definition.id}`);
      components.set(definition.id, { definition, ...registration });
    }
    for (const view of source.views ?? []) {
      if (definitions.has(view.id)) throw new Error(`Duplicate view: ${view.id}`);
      definitions.set(view.id, view);
    }
    for (const definition of source.tasks ?? []) {
      if (tasks.has(definition.id)) throw new Error(`Duplicate task: ${definition.id}`);
      tasks.set(definition.id, { definition, module });
    }
    for (const definition of source.events ?? []) {
      if (events.has(definition.type)) throw new Error(`Duplicate event: ${definition.type}`);
      events.set(definition.type, { definition, module });
    }
  }
  const saves = [config, ...modules].some((source) => source.commands?.some(needsState));
  if (
    !config.state &&
    (components.size || definitions.size || tasks.size || saves || config.resident)
  )
    throw new Error(
      "Set `state` in createHandler to use components, modals, views, cooldowns and tasks",
    );
  if (config.i18n) checkTranslations(config.i18n, [config, ...modules]);
  const logger = createLoggerFactory(config.logger);
  const views = createHttpViews(config, definitions, components, logger);
  return {
    config,
    commands,
    components,
    events,
    views,
    idle: createHttpIdle(config),
    tasks: createHttpTasks({ config, tasks, views, logger }),
    logger,
  };
}

/** Whether a command or one of its subcommands has a cooldown or a modal. */
function needsState(command: HttpCommand): boolean {
  if (command.cooldown !== undefined || command.modal) return true;
  if (command.commandKind !== "slash") return false;
  const { commands = [], groups = [] } = command;
  return [...commands, ...groups.flatMap((group) => group.commands)].some(needsState);
}

/**
 * Creates a Fetch handler for Discord's interactions and webhook events.
 *
 * @param config - The public key and what the app handles.
 * @returns A handler to export from a Worker, or to call from any Fetch server.
 * @throws Error if there are components, views, cooldowns or tasks but no `state`.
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
  const { views } = app;
  const running = createRunning(app.logger);

  function track(task: Promise<void>, ctx?: HttpExecutionContext) {
    if (ctx) ctx.waitUntil(task);
    else running.add(task);
  }

  return {
    async fetch(request, env = {} as HttpEnv, ctx) {
      if (request.method !== "POST")
        return new Response(null, { status: 405, headers: { Allow: "POST" } });
      const body = await verifyRequest(request, publicKeyFor(config, env));
      if (!body) return new Response(null, { status: 401 });

      const payload = parsePayload(body);
      if (!payload) return new Response(null, { status: 400 });
      if (payload.type === ApplicationWebhookType.Ping) return new Response(null, { status: 204 });
      // Discord uses type 1 for both a webhook delivery and an interaction ping.
      if ("event" in payload) {
        // Either ack() or the end of the handler decides the status, whichever comes first.
        const { promise, resolve, reject } = Promise.withResolvers<number>();
        const ack = () => resolve(204);
        track(dispatchEvent(app, payload, env, ack).then(resolve, reject), ctx);
        return new Response(null, { status: await promise });
      }
      if (payload.type === InteractionType.Ping)
        return Response.json({ type: InteractionResponseType.Pong });
      const responder = createResponder(payload, config.fetch ?? fetch);
      track(dispatch(app, payload, env, responder), ctx);
      return responder.response;
    },
    commandData: () =>
      app.commands.serialize((command) =>
        serializeCommand(translateCommand(command, config.i18n), config),
      ),
    api: (env = {} as HttpEnv) => views.api(env),
    bot: (env = {} as HttpEnv) => views.bot(env),
    views: {
      with: (env, ...view) =>
        app.tasks.within(env, storeFor(config, env), () => views.with(env, ...view)),
    },
    async wake(env, id) {
      const task = taskId(id);
      if (task) await app.tasks.wake(env, task);
      else if (isIdleKey(id)) await app.idle.wake(env, id);
      else await app.tasks.within(env, storeFor(config, env), () => views.wake(env, id));
    },
    attach: (env = {} as HttpEnv) => app.tasks.attach(env, running),
    async detach() {
      app.tasks.detach();
      const wait = await running.finish();
      app.idle.stop();
      await wait(views.detach());
    },
  };
}

type Payload = APIInteraction | { type: ApplicationWebhookType.Ping } | Webhook;

const nonempty = (value: unknown) => typeof value === "string" && value.length > 0;

function parsePayload(body: Uint8Array): Payload | undefined {
  let payload: Payload | null;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
  if (!payload || typeof payload !== "object") return;
  if ("event" in payload) {
    if (payload.type !== ApplicationWebhookType.Event || payload.version !== 1) return;
    const { application_id, event } = payload;
    if (nonempty(application_id) && nonempty(event?.type) && nonempty(event.timestamp))
      return payload;
    return;
  }
  if (payload.type === ApplicationWebhookType.Ping || payload.type === InteractionType.Ping)
    return payload;
  if (payload.data && payload.application_id && payload.token && payload.id) return payload;
}
