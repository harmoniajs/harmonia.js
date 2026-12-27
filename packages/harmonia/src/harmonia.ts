import {
  Events,
  type Client,
  type CommandInteraction,
  type Interaction,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord.js";
import type { Api } from "./api.js";
import type { Bot, BotContext } from "./bot.js";
import type { Availability } from "./command-settings.js";
import { bindComponent, type ComponentRuntime } from "./components.js";
import type { AnyGuard } from "./guards.js";
import type { ViewDefinition, ViewHandle } from "./integrations.js";
import { CommandRegistry } from "./internal/command-registry.js";
import { finishDraft, type DraftContext } from "./internal/drafts.js";
import { createForms } from "./internal/forms.js";
import { createContext } from "./internal/gateway-bot.js";
import {
  dispatch,
  type RegisteredCommand,
  type RegisteredComponent,
} from "./internal/gateway-dispatch.js";
import { listen } from "./internal/gateway-events.js";
import { createGatewayTasks } from "./internal/gateway-tasks.js";
import { createGatewayViews, viewKey, type GatewayViews } from "./internal/gateway-views.js";
import { createIdleTimers } from "./internal/idle-pages.js";
import { createRunning } from "./internal/running.js";
import { serializeCommand } from "./internal/serialize-command.js";
import { checkTranslations, translateCommand } from "./internal/translations.js";
import { toError } from "./internal/values.js";
import type { LocaleFiles } from "./locale-texts.js";
import { createLog, createLoggerFactory, type LoggerFactory } from "./logger.js";
import type { Messages } from "./messages.js";
import type { HarmoniaModule, InteractionErrorHandler, ModuleCleanup } from "./modules.js";
import type { StateStore } from "./store.js";
import { bindTask, type AnyTaskDefinition } from "./tasks.js";

/** Options for {@link Harmonia}. `install` and `contexts` are defaults for every command. */
export interface HarmoniaConfig extends Availability {
  /** The commands, components, views, tasks and events to register. */
  modules: readonly HarmoniaModule[];
  /** Where components, views, cooldowns and tasks are saved. */
  state: StateStore;
  /**
   * Creates the loggers.
   *
   * @defaultValue Prints everything except `debug` to the console.
   */
  logger?: LoggerFactory;
  /** Checks that run before every command and component, and before their module's guards. */
  guards?: readonly AnyGuard[];
  /** Replaces Harmonia's own messages. */
  messages?: Messages;
  /** Translates the commands and modals. Create it with `defineI18n()` from `harmonia.js/i18n`. */
  i18n?: LocaleFiles;
  /** Handles errors that no command, component or module handled. */
  onError?: InteractionErrorHandler;
}

/**
 * Runs commands, components, views, tasks and event handlers on a Discord.js client.
 *
 * @example
 * ```ts
 * const app = new Harmonia({ modules: [greetings], state: createMemoryStore() });
 *
 * const detach = await app.attach(client);
 * await client.login(process.env.DISCORD_TOKEN);
 * ```
 */
export class Harmonia {
  /** The registered modules. */
  readonly modules: readonly HarmoniaModule[];
  /** The translations of the commands and modals. */
  readonly i18n?: LocaleFiles;

  private readonly availability: Availability;
  private readonly state: StateStore;
  private readonly logger: LoggerFactory;
  private readonly guards?: readonly AnyGuard[];
  private readonly messages?: Messages;
  private readonly onError?: InteractionErrorHandler;
  private readonly commands = new CommandRegistry<RegisteredCommand>();
  private readonly components = new Map<string, RegisteredComponent>();
  private readonly drafts: DraftContext;
  private readonly mounted: GatewayViews;
  private readonly tasks: ReturnType<typeof createGatewayTasks>;
  private attached = false;
  private context?: BotContext;

  /** Finds durable views from outside their handlers. */
  readonly views = {
    /**
     * Finds a durable view, such as to update it when an order ships.
     *
     * @param definition - The view's definition, registered in a module's `views`.
     * @param id - The `id` of the handle that `mount()` returned.
     * @returns The view's handle, or `undefined` if the view has ended or expired.
     * @throws Error if the app isn't attached or the definition isn't registered.
     */
    get: <Definition extends ViewDefinition>(
      definition: Definition,
      id: string,
    ): Promise<ViewHandle<Definition> | undefined> => this.mounted.get(definition, id),
  };

  constructor(config: HarmoniaConfig) {
    this.modules = config.modules;
    this.i18n = config.i18n;
    this.availability = { install: config.install, contexts: config.contexts };
    this.state = config.state;
    this.logger = createLoggerFactory(config.logger);
    this.guards = config.guards;
    this.messages = config.messages;
    this.onError = config.onError;
    this.drafts = { components: this.components, store: () => this.state, i18n: this.i18n };

    // Discord.js doesn't wait until a component is saved.
    const runtime: ComponentRuntime = {
      serialize: (draft) => {
        const { component, save } = finishDraft(draft, this.drafts);
        save().catch((cause: unknown) =>
          this.logger("harmonia").error({ error: toError(cause) }, "failed to save a component"),
        );
        return component;
      },
    };
    const views = new Map<string, ViewDefinition>();
    const tasks = new Map<string, { definition: AnyTaskDefinition; module: HarmoniaModule }>();
    for (const module of this.modules) {
      for (const definition of module.views ?? []) {
        const key = viewKey(definition);
        if (views.has(key)) throw new Error(`Duplicate view: ${definition.id}`);
        views.set(key, definition);
      }
      for (const definition of module.commands ?? []) this.commands.add({ definition, module });
      for (const definition of module.components ?? []) {
        if (this.components.has(definition.id))
          throw new Error(`Duplicate component ID: ${definition.id}`);
        this.components.set(definition.id, { definition, module });
        bindComponent(definition, runtime);
      }
      for (const definition of module.tasks ?? []) {
        if (tasks.has(definition.id)) throw new Error(`Duplicate task: ${definition.id}`);
        tasks.set(definition.id, { definition, module });
      }
    }
    if (this.i18n) checkTranslations(this.i18n, this.modules);
    this.mounted = createGatewayViews(views, this.state, this.logger);
    this.tasks = createGatewayTasks(tasks, this.state, this.logger);
    for (const { definition } of tasks.values()) bindTask(definition, this.tasks);
  }

  /**
   * The `api` that handlers receive, for other code.
   *
   * @throws Error if the app isn't attached.
   *
   * @example
   * ```ts
   * await app.api.guilds.addRoleToMember(guildId, userId, roleId);
   * ```
   */
  get api(): Api {
    return this.connected().api;
  }

  /**
   * The `bot` that handlers receive, for other code.
   *
   * @throws Error if the app isn't attached.
   *
   * @example
   * ```ts
   * await app.bot.send(channelId, "A new version is out!");
   * ```
   */
  get bot(): Bot {
    return this.connected().bot;
  }

  /**
   * Converts the commands and their translations to Discord's format, for a custom deployment
   * script.
   *
   * @returns The commands' JSON.
   * @throws Error if there are more than 100 commands.
   */
  commandData(): RESTPostAPIApplicationCommandsJSONBody[] {
    return this.commands.serialize((command) =>
      serializeCommand(translateCommand(command, this.i18n), this.availability),
    );
  }

  /**
   * Starts handling a client's interactions, runs each module's `setup`, handles events, and runs
   * tasks once the client is logged in. This doesn't log in or publish commands.
   *
   * @param client - The Discord.js client.
   * @returns A function that stops handling interactions and events, waits up to 8 seconds for the
   * running handlers and cleans up the modules.
   * @throws Error if the app is already attached.
   */
  async attach(client: Client): Promise<() => Promise<void>> {
    if (this.attached) throw new Error("This Harmonia instance is already attached");
    this.attached = true;

    const { commands, components, drafts, mounted: views, state, logger } = this;
    const { guards, messages, onError } = this;
    const timers = createIdleTimers();
    const context = createContext(client, views, drafts);
    this.context = context;
    const app = {
      ...context,
      commands,
      components,
      drafts,
      forms: createForms<CommandInteraction>(),
      views,
      timers,
      state,
      logger,
      guards,
      messages,
      onError,
    };
    const running = createRunning(logger);
    const listener = (interaction: Interaction) => {
      const task = dispatch(app, interaction).catch((cause: unknown) => {
        const data = { error: toError(cause), interactionId: interaction.id };
        logger("harmonia").error(data, "dispatch failed");
      });
      running.add(task);
      // Discord.js ignores it, but `testBot()` waits for it.
      return task;
    };
    const cleanups: ModuleCleanup[] = [];
    let stopListening = () => {};
    const stop = async () => {
      client.off(Events.InteractionCreate, listener);
      stopListening();
      this.tasks.detach();
      const wait = await running.finish();
      timers.stop();
      const errors = await runCleanups([() => wait(views.detach()), ...cleanups]);
      this.attached = false;
      this.context = undefined;
      return errors;
    };

    client.on(Events.InteractionCreate, listener);
    try {
      views.attach(client, context.api);
      for (const module of this.modules) {
        const log = createLog(logger(module.name ?? "harmonia"));
        const cleanup = await module.setup?.({ client, ...context, log });
        if (cleanup) cleanups.push(cleanup);
      }
      this.tasks.attach(client, context, running);
      // After the tasks, so that a handler for `clientReady` can schedule one.
      stopListening = listen(client, this.modules, context, logger, running);
    } catch (cause) {
      const errors = await stop();
      if (!errors.length) throw cause;
      throw new AggregateError(
        [cause, ...errors],
        "Harmonia attachment failed and rollback had errors",
      );
    }

    let detached = false;
    return async () => {
      if (detached) return;
      detached = true;
      const errors = await stop();
      if (errors.length) throw new AggregateError(errors, "Harmonia cleanup failed");
    };
  }

  private connected() {
    if (!this.context) throw new Error("Attach Harmonia before using `bot` or `api`");
    return this.context;
  }
}

/** Runs cleanups from last to first, and returns the errors. */
async function runCleanups(cleanups: readonly ModuleCleanup[]) {
  const errors: unknown[] = [];
  for (const cleanup of cleanups.toReversed()) {
    try {
      await cleanup();
    } catch (cause) {
      errors.push(cause);
    }
  }
  return errors;
}
