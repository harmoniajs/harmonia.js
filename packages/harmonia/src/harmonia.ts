import {
  Events,
  GuildMember,
  MessageFlags,
  MessageFlagsBitField,
  type APIApplicationCommand,
  type APIModalInteractionResponseCallbackData,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type CommandInteractionOption,
  type Interaction,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  type InteractionUpdateOptions,
  type MessageContextMenuCommandInteraction,
  type MessageFlagsResolvable,
  type ModalSubmitInteraction,
  type RepliableInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
  type UserContextMenuCommandInteraction,
} from "discord.js";

import {
  type AnyCommandDefinition,
  type AutocompleteChoice,
  type AutocompleteOptionValues,
  type CommandResponse,
  type ContextCommandDefinition,
  type InteractionTarget,
  type OptionMap,
  type SlashCommandDefinition,
  serializeCommand,
} from "./commands.js";
import { CommandRegistry } from "./internal/command-registry.js";
import type { OptionValues } from "./options.js";
import {
  type AnyComponentDefinition,
  type BoundMake,
  type BoundOpen,
  type ComponentContext,
  type ComponentDefinitionBase,
  type ComponentErrorHandler,
  type ComponentInteractionContext,
  type ComponentMaker,
  type ComponentOpener,
  type ComponentOwnership,
  type ComponentResponse,
  type ComponentState,
  type ComponentStateInputValue,
  bindComponent,
  lifetimeMs,
} from "./components.js";
import type { FieldMap, InferFields } from "./fields.js";
import {
  allow,
  deny,
  isGuardDenied,
  type AnyGuard,
  type GuardAllow,
  type GuardBaseContext,
  type GuardDeny,
  type GuardExtensions,
} from "./guards.js";
import { hasProperty, isPrimitive } from "./internal/values.js";
import { defaultLoggerFactory, type Logger, type LoggerFactory } from "./logger.js";
import type { HarmoniaModule, InteractionErrorHandler, ModuleCleanup } from "./modules.js";
import { isWrappedResponse, responseData } from "./responses.js";
import {
  isJsonValue,
  jsonRoundTrip,
  parseSchema,
  type JsonValue,
  type SchemaOutput,
  type StandardSchemaV1,
} from "./schema.js";
import type { StateStore } from "./store.js";
import {
  isViewResponse,
  type Integration,
  type IntegrationRuntime,
  type AnyViewDefinition,
  type BoundMount,
  type InitialViewState,
  type ViewHandle,
  type ViewMountContext,
  type ViewMountOptions,
} from "./integrations.js";

type RoutedComponentInteraction = ComponentInteractionContext["interaction"];
type CompletionResponse = CommandResponse | ComponentResponse;
type ErrorBoundary = () => ComponentResponse | Promise<ComponentResponse>;

const componentKeyPrefix = "harmonia:component:";
const componentCustomIdPrefix = "h:";

interface ComponentInstance {
  definitionId: string;
  ownerId?: string;
  shared: boolean;
  state?: JsonValue;
}

interface RegisteredCommand {
  definition: AnyCommandDefinition;
  module: HarmoniaModule;
}

interface RegisteredComponent {
  definition: AnyComponentDefinition;
  module: HarmoniaModule;
}

interface ResponsePolicy {
  defer?: boolean;
  update?: boolean;
  ephemeral?: boolean;
}

interface RunnableComponentDefinition<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  ComponentInteraction extends RoutedComponentInteraction,
  Extra extends object,
> extends ComponentDefinitionBase<Schema, Guards> {
  run(
    context: ComponentContext<Schema, Guards, ComponentInteraction, Extra>,
  ): ComponentResponse | Promise<ComponentResponse>;
  readonly onError?: ComponentErrorHandler<Schema, ComponentInteraction, Extra>;
}

interface RuntimeAutocompleteContext {
  interaction: AutocompleteInteraction;
  options: AutocompleteOptionValues<OptionMap>;
  value: string | number;
}

type RuntimeAutocompleteHandler = (
  context: RuntimeAutocompleteContext,
) => readonly AutocompleteChoice[] | Promise<readonly AutocompleteChoice[]>;

export interface HarmoniaConfig {
  modules: readonly HarmoniaModule[];
  state: StateStore;
  logger?: LoggerFactory;
  onError?: InteractionErrorHandler;
  integrations?: readonly Integration[];
}

export class Harmonia {
  readonly modules: readonly HarmoniaModule[];

  private readonly state: StateStore;
  private readonly loggerFactory: LoggerFactory;
  private readonly onError?: InteractionErrorHandler;
  private readonly commands = new CommandRegistry<RegisteredCommand>();
  private readonly components = new Map<string, RegisteredComponent>();
  private attached = false;
  private readonly integrations: readonly Integration[];
  private readonly runtimes = new Map<string, IntegrationRuntime>();
  private readonly viewDefinitions = new Map<string, AnyViewDefinition>();

  readonly views = {
    get: async <Definition extends AnyViewDefinition>(
      definition: Definition,
      id: string,
    ): Promise<ViewHandle<Definition> | undefined> => {
      const runtime = this.viewRuntime(definition);
      // SAFETY: the integration owns the registered definition and its corresponding handle type.
      return (await runtime.get(definition, id)) as ViewHandle<Definition> | undefined;
    },
  };

  constructor(config: HarmoniaConfig) {
    this.modules = config.modules;
    this.state = config.state;
    this.loggerFactory = config.logger ?? defaultLoggerFactory;
    this.onError = config.onError;
    this.integrations = config.integrations ?? [];
    if (
      new Set(this.integrations.map((integration) => integration.name)).size !==
      this.integrations.length
    )
      throw new Error("Duplicate integration name");
    this.register();
  }

  commandData(): RESTPostAPIApplicationCommandsJSONBody[] {
    return this.commands.serialize(serializeCommand);
  }

  async attach(client: Client): Promise<() => Promise<void>> {
    if (this.attached) throw new Error("This Harmonia instance is already attached");
    this.attached = true;

    let detached = false;
    const cleanups: ModuleCleanup[] = [];
    const listener = (interaction: Interaction) => {
      void this.dispatch(interaction).catch((cause) => {
        this.loggerFactory("harmonia").error(
          { error: cause, interactionId: interaction.id },
          "dispatch failed",
        );
      });
    };

    client.on(Events.InteractionCreate, listener);
    try {
      for (const integration of this.integrations) {
        const runtime = integration.create({
          client,
          state: this.state,
          views: [...this.viewDefinitions.values()].filter(
            (definition) => definition.integration === integration.name,
          ),
          log: this.loggerFactory(integration.name),
        });
        this.runtimes.set(integration.name, runtime);
        cleanups.push(async () => {
          try {
            await runtime.detach();
          } finally {
            this.runtimes.delete(integration.name);
          }
        });
      }
      for (const module of this.modules) {
        if (!module.setup) continue;
        const cleanup = await module.setup({
          client,
        });
        if (cleanup) cleanups.push(cleanup);
      }
    } catch (cause) {
      client.off(Events.InteractionCreate, listener);
      this.attached = false;
      const cleanupErrors = await runCleanups(cleanups);
      if (cleanupErrors.length) {
        throw new AggregateError(
          [cause, ...cleanupErrors],
          "Harmonia attachment failed and rollback had errors",
        );
      }
      throw cause;
    }

    return async () => {
      if (detached) return;
      detached = true;
      client.off(Events.InteractionCreate, listener);
      this.attached = false;

      const errors = await runCleanups(cleanups);
      if (errors.length) throw new AggregateError(errors, "Harmonia cleanup failed");
    };
  }

  async mint<
    Schema extends StandardSchemaV1 | undefined,
    Guards extends readonly AnyGuard[] | undefined,
  >(
    definition: ComponentDefinitionBase<Schema, Guards>,
    stateInput: ComponentStateInputValue<Schema>,
    ownership: ComponentOwnership,
  ): Promise<string> {
    let state: JsonValue | undefined;
    if (definition.state) {
      state = jsonRoundTrip(stateInput);
      await parseSchema(definition.state, state);
    } else if (stateInput !== undefined) {
      throw new Error(`Component ${definition.id} does not accept state`);
    }

    const token = randomToken();
    const instance: ComponentInstance = {
      definitionId: definition.id,
      ownerId: ownership.ownerId,
      shared: ownership.shared,
      state,
    };
    await this.state.set(
      componentKeyPrefix + token,
      JSON.stringify(instance),
      lifetimeMs(definition.lifetime),
    );
    return componentCustomIdPrefix + token;
  }

  private register(): void {
    for (const module of this.modules) {
      for (const definition of module.views ?? []) {
        if (!this.integrations.some((integration) => integration.name === definition.integration))
          throw new Error(
            `View ${definition.id} requires the ${definition.integration} integration`,
          );
        const key = `${definition.integration}:${definition.id}`;
        if (this.viewDefinitions.has(key)) throw new Error(`Duplicate view: ${definition.id}`);
        this.viewDefinitions.set(key, definition);
      }
      for (const definition of module.commands ?? []) {
        this.commands.add({ definition, module });
      }

      for (const definition of module.components ?? []) {
        if (this.components.has(definition.id)) {
          throw new Error(`Duplicate component ID: ${definition.id}`);
        }
        this.components.set(definition.id, { definition, module });
        bindComponent(definition, this);
      }
    }
  }

  private async dispatch(interaction: Interaction): Promise<void> {
    for (const runtime of this.runtimes.values()) {
      if (await runtime.dispatch(interaction)) return;
    }
    if (interaction.isAutocomplete()) return this.dispatchAutocomplete(interaction);
    if (interaction.isChatInputCommand()) return this.dispatchSlashCommand(interaction);
    if (interaction.isUserContextMenuCommand()) return this.dispatchUserCommand(interaction);
    if (interaction.isMessageContextMenuCommand()) return this.dispatchMessageCommand(interaction);
    if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
      return this.dispatchComponent(interaction);
    }
  }

  private async dispatchSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    const registered = this.commands.get("slash", interaction.commandName);
    if (!registered || registered.definition.commandKind !== "slash") return;
    const route = resolveSlashRoute(registered.definition, interaction);
    if (!route || !hasSlashRun(route)) return;
    await this.dispatchSlashRoute(route, interaction, registered.module);
  }

  private async dispatchSlashRoute<
    Options extends OptionMap,
    Guards extends readonly AnyGuard[] | undefined,
  >(
    route: SlashCommandDefinition<Options, Guards> & {
      run: NonNullable<SlashCommandDefinition<Options, Guards>["run"]>;
    },
    interaction: ChatInputCommandInteraction,
    module: HarmoniaModule,
  ): Promise<void> {
    const log = this.routeLogger(module, route.name, interaction.id);
    await this.defer(interaction, route);

    let options;
    try {
      options = extractCommandOptions(route, interaction);
    } catch (cause) {
      await this.handleError(cause, interaction, module, log);
      return;
    }

    const context = this.commandContext(interaction, { options }, route);
    let guarded;
    try {
      guarded = await this.runGuards<Guards, typeof context>(module.guards, route.guards, context);
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    if (isGuardDenied(guarded)) {
      if (guarded.response !== undefined) await this.complete(interaction, guarded.response, route);
      return;
    }

    let response: CommandResponse;
    try {
      response = await route.run(applyGuardExtensions(context, guarded.extension));
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    await this.complete(interaction, response, route);
  }

  private async dispatchUserCommand(interaction: UserContextMenuCommandInteraction): Promise<void> {
    const registered = this.commands.get("user", interaction.commandName);
    if (!registered || registered.definition.commandKind !== "user") return;
    await this.dispatchContextRoute(
      registered.definition,
      interaction,
      interaction.targetUser,
      registered.module,
    );
  }

  private async dispatchMessageCommand(
    interaction: MessageContextMenuCommandInteraction,
  ): Promise<void> {
    const registered = this.commands.get("message", interaction.commandName);
    if (!registered || registered.definition.commandKind !== "message") return;
    await this.dispatchContextRoute(
      registered.definition,
      interaction,
      interaction.targetMessage,
      registered.module,
    );
  }

  private async dispatchContextRoute<
    Kind extends "user" | "message",
    ContextInteraction extends
      | UserContextMenuCommandInteraction
      | MessageContextMenuCommandInteraction,
    Guards extends readonly AnyGuard[] | undefined,
  >(
    route: ContextCommandDefinition<Kind, ContextInteraction, Guards>,
    interaction: ContextInteraction,
    target: InteractionTarget<ContextInteraction>,
    module: HarmoniaModule,
  ): Promise<void> {
    const log = this.routeLogger(module, route.name, interaction.id);
    await this.defer(interaction, route);
    const context = this.commandContext(interaction, { target }, route);

    let guarded;
    try {
      guarded = await this.runGuards<Guards, typeof context>(module.guards, route.guards, context);
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    if (isGuardDenied(guarded)) {
      if (guarded.response !== undefined) await this.complete(interaction, guarded.response, route);
      return;
    }

    let response: CommandResponse;
    try {
      response = await route.run(applyGuardExtensions(context, guarded.extension));
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    await this.complete(interaction, response, route);
  }

  private async dispatchAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const registered = this.commands.get("slash", interaction.commandName);
    if (!registered || registered.definition.commandKind !== "slash") return;
    const route = resolveSlashRoute(registered.definition, interaction);
    const focused = interaction.options.getFocused(true);
    const handler = route ? resolveAutocompleteHandler(route, focused.name) : undefined;
    if (!route || !handler) return interaction.respond([]);

    const log = this.routeLogger(registered.module, route.name, interaction.id);
    try {
      const choices = await handler({
        interaction,
        options: autocompleteOptions(route, interaction),
        value: focused.value,
      });
      await interaction.respond(choices.slice(0, 25));
    } catch (cause) {
      log.error({ error: cause, interactionId: interaction.id }, "autocomplete failed");
      if (!interaction.responded) await interaction.respond([]);
    }
  }

  private async dispatchComponent(interaction: RoutedComponentInteraction): Promise<void> {
    const token = componentToken(interaction.customId);
    if (!token) return;

    const key = componentKeyPrefix + token;
    const serialized = await this.state.get(key);
    if (!serialized) return this.unavailable(interaction);

    let instance: ComponentInstance;
    try {
      instance = parseInstance(serialized);
    } catch (cause) {
      await this.state.delete(key);
      this.loggerFactory("harmonia").error(
        { error: cause, customId: interaction.customId },
        "invalid component state",
      );
      return this.unavailable(interaction);
    }

    const registered = this.components.get(instance.definitionId);
    if (!registered) return this.unavailable(interaction);
    if (!instance.shared && instance.ownerId !== interaction.user.id) {
      return this.unavailable(interaction);
    }

    const route = registered.definition;
    const log = this.routeLogger(registered.module, route.id, interaction.id);
    await this.defer(interaction, route);

    if (route.componentKind === "button" && interaction.isButton()) {
      return this.dispatchComponentRoute(
        route,
        interaction,
        instance,
        {},
        registered.module,
        log,
        key,
      );
    }
    if (route.componentKind === "string-select" && interaction.isStringSelectMenu()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        async () => ({ values: await parseSelectValues(route.value, interaction.values) }),
      );
    }
    if (route.componentKind === "user-select" && interaction.isUserSelectMenu()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        () => ({
          values: interaction.values.map((id) => {
            const member = interaction.members.get(id);
            if (member instanceof GuildMember) return member;
            return requiredCollectionValue(interaction.users.get(id), "user", id);
          }),
        }),
      );
    }
    if (route.componentKind === "role-select" && interaction.isRoleSelectMenu()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        () => ({
          values: interaction.values.map((id) =>
            requiredCollectionValue(interaction.roles.get(id), "role", id),
          ),
        }),
      );
    }
    if (route.componentKind === "channel-select" && interaction.isChannelSelectMenu()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        () => ({
          values: interaction.values.map((id) =>
            requiredCollectionValue(interaction.channels.get(id), "channel", id),
          ),
        }),
      );
    }
    if (route.componentKind === "mentionable-select" && interaction.isMentionableSelectMenu()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        () => ({
          values: interaction.values.map((id) => {
            const member = interaction.members.get(id);
            if (member instanceof GuildMember) return member;
            return requiredCollectionValue(
              interaction.users.get(id) ?? interaction.roles.get(id),
              "mentionable",
              id,
            );
          }),
        }),
      );
    }
    if (route.componentKind === "modal" && interaction.isModalSubmit()) {
      return this.prepareComponentRoute(
        route,
        interaction,
        instance,
        registered.module,
        log,
        key,
        () => ({ fields: extractFields(route.fields, interaction) }),
      );
    }

    await this.unavailable(interaction);
  }

  private async prepareComponentRoute<
    Schema extends StandardSchemaV1 | undefined,
    Guards extends readonly AnyGuard[] | undefined,
    ComponentInteraction extends RoutedComponentInteraction,
    Extra extends object,
  >(
    route: RunnableComponentDefinition<Schema, Guards, ComponentInteraction, Extra>,
    interaction: ComponentInteraction,
    instance: ComponentInstance,
    module: HarmoniaModule,
    log: Logger,
    key: string,
    prepare: () => Extra | Promise<Extra>,
  ): Promise<void> {
    let extra: Extra;
    try {
      extra = await prepare();
    } catch (cause) {
      await this.handleError(cause, interaction, module, log);
      return;
    }
    await this.dispatchComponentRoute(route, interaction, instance, extra, module, log, key);
  }

  private async dispatchComponentRoute<
    Schema extends StandardSchemaV1 | undefined,
    Guards extends readonly AnyGuard[] | undefined,
    ComponentInteraction extends RoutedComponentInteraction,
    Extra extends object,
  >(
    route: RunnableComponentDefinition<Schema, Guards, ComponentInteraction, Extra>,
    interaction: ComponentInteraction,
    instance: ComponentInstance,
    extra: Extra,
    module: HarmoniaModule,
    log: Logger,
    key: string,
  ): Promise<void> {
    let state: ComponentState<Schema>;
    try {
      state = await parseComponentState(route, instance.state);
    } catch (cause) {
      await this.state.delete(key);
      await this.handleError(cause, interaction, module, log);
      return;
    }

    const context = this.commandContext(interaction, { state, ...extra }, route);
    let guarded;
    try {
      guarded = await this.runGuards<Guards, typeof context>(module.guards, route.guards, context);
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    if (isGuardDenied(guarded)) {
      if (guarded.response !== undefined) await this.complete(interaction, guarded.response, route);
      return;
    }

    if (route.consume === "once") {
      const consumed = await this.state.take(key);
      if (!consumed) return this.unavailable(interaction);
    }

    let response: ComponentResponse;
    try {
      response = await route.run(applyGuardExtensions(context, guarded.extension));
    } catch (cause) {
      await this.handleRouteError(
        cause,
        interaction,
        module,
        log,
        route.onError ? () => route.onError?.({ ...context, error: cause }) : undefined,
      );
      return;
    }
    await this.complete(interaction, response, route);
  }

  private commandContext<ContextInteraction extends Interaction, Extra extends object>(
    interaction: ContextInteraction,
    extra: Extra,
    policy: ResponsePolicy,
  ) {
    const make: BoundMake = <Options extends object, Result>(
      definition: ComponentMaker<Options, Result>,
      options: NoInfer<Options>,
    ) => definition.make({ ...options, ownerId: interaction.user.id });
    const open: BoundOpen = <Options extends object, Result>(
      definition: ComponentOpener<Options, Result>,
      options: NoInfer<Options>,
    ) => definition.open({ ...options, ownerId: interaction.user.id });
    const mount: BoundMount = (definition, state, options) => {
      if (!interaction.isRepliable()) throw new Error("This interaction cannot mount a view");
      return this.mountView(definition, state, options ?? {}, {
        interaction,
        ephemeral: policy.ephemeral,
        update: policy.update,
      });
    };
    return { interaction, make, open, mount, ...extra };
  }

  private viewRuntime(definition: AnyViewDefinition): IntegrationRuntime {
    if (this.viewDefinitions.get(`${definition.integration}:${definition.id}`) !== definition)
      throw new Error(`Register ${definition.id} in module.views before using it`);
    const runtime = this.runtimes.get(definition.integration);
    if (!runtime) throw new Error("Attach Harmonia before using views");
    return runtime;
  }

  private async mountView<Definition extends AnyViewDefinition>(
    definition: Definition,
    state: InitialViewState<Definition>,
    options: ViewMountOptions,
    context: ViewMountContext,
  ): Promise<ViewHandle<Definition>> {
    // SAFETY: the runtime is selected by the registered definition's integration and owns its handle.
    return (await this.viewRuntime(definition).mount(
      definition,
      state,
      options,
      context,
    )) as ViewHandle<Definition>;
  }

  private async runGuards<
    Guards extends readonly AnyGuard[] | undefined,
    Context extends GuardBaseContext,
  >(
    moduleGuards: readonly AnyGuard[] | undefined,
    routeGuards: Guards | undefined,
    context: Context,
  ): Promise<GuardAllow<GuardExtensions<Guards>> | GuardDeny> {
    const extension = {};
    for (const current of [...(moduleGuards ?? []), ...(routeGuards ?? [])]) {
      const result = await current.callback({
        ...context,
        ...extension,
        allow,
        deny,
      });
      if (isGuardDenied(result)) return result;
      Object.assign(extension, result.extension);
    }

    // SAFETY: every successful route guard extension was assigned in route order.
    return allow(extension as GuardExtensions<Guards>);
  }

  private async defer(interaction: RepliableInteraction, policy: ResponsePolicy): Promise<void> {
    if (!policy.defer || interaction.deferred || interaction.replied) return;
    if (policy.update && interaction.isMessageComponent()) {
      await interaction.deferUpdate();
      return;
    }
    await interaction.deferReply({ flags: policy.ephemeral ? MessageFlags.Ephemeral : undefined });
  }

  private async complete(
    interaction: RepliableInteraction,
    response: CompletionResponse,
    policy: ResponsePolicy,
  ): Promise<void> {
    if (response === undefined) return;
    if (isViewResponse(response)) {
      await this.mountView(response.definition, response.state, response.options, {
        interaction,
        ephemeral: policy.ephemeral,
        update: policy.update,
      });
      return;
    }
    if (isModalResponse(response)) {
      if (!("showModal" in interaction)) throw new Error("This interaction cannot open a modal");
      await interaction.showModal(response);
      return;
    }

    const data = responseData(response, policy.ephemeral);
    const privateReply = (replyFlags(data.flags) & MessageFlags.Ephemeral) !== 0;
    if (privateReply && interaction.deferred && interaction.ephemeral !== true) {
      // Discord can treat the first follow-up after deferReply as a public edit.
      // deferUpdate leaves ephemeral null and must never overwrite the source message.
      if (!interaction.replied && interaction.ephemeral === false)
        await interaction.editReply({ content: "Responded privately." });
      await interaction.followUp(data);
      return;
    }
    if (privateReply && policy.update && !interaction.replied) {
      await interaction.reply(data);
      return;
    }
    if (policy.update && interaction.isMessageComponent()) {
      if (interaction.deferred) await interaction.editReply(editResponseData(data));
      else if (interaction.replied) await interaction.followUp(data);
      else await interaction.update(updateResponseData(data));
      return;
    }
    if (interaction.deferred) await interaction.editReply(editResponseData(data));
    else if (interaction.replied) await interaction.followUp(data);
    else await interaction.reply(data);
  }

  private async handleRouteError(
    cause: unknown,
    interaction: Interaction,
    module: HarmoniaModule,
    log: Logger,
    boundary?: ErrorBoundary,
  ): Promise<void> {
    if (boundary && (await this.runErrorBoundary(cause, interaction, log, boundary))) return;
    await this.handleError(cause, interaction, module, log);
  }

  private async handleError(
    cause: unknown,
    interaction: Interaction,
    module: HarmoniaModule,
    log: Logger,
  ): Promise<void> {
    for (const handler of [module.onError, this.onError]) {
      if (!handler) continue;
      const handled = await this.runErrorBoundary(cause, interaction, log, () =>
        handler({ error: cause, interaction, module }),
      );
      if (handled) return;
    }

    log.error({ error: cause, interactionId: interaction.id }, "unhandled interaction error");
    if (!interaction.isRepliable()) return;
    try {
      await this.complete(interaction, "Something went wrong.", { ephemeral: true });
    } catch (responseError) {
      log.error({ error: responseError, originalError: cause }, "failed to send error response");
    }
  }

  private async runErrorBoundary(
    cause: unknown,
    interaction: Interaction,
    log: Logger,
    boundary: ErrorBoundary,
  ): Promise<boolean> {
    const acknowledgedBefore = isAcknowledged(interaction);
    let response: ComponentResponse;
    try {
      response = await boundary();
    } catch (boundaryError) {
      log.error({ error: boundaryError, originalError: cause }, "error boundary failed");
      return false;
    }

    if (response !== undefined && interaction.isRepliable()) {
      await this.complete(interaction, response, {});
      return true;
    }
    return !acknowledgedBefore && isAcknowledged(interaction);
  }

  private async unavailable(interaction: RepliableInteraction): Promise<void> {
    await this.complete(interaction, "This interaction is no longer available.", {
      ephemeral: true,
    });
  }

  private routeLogger(module: HarmoniaModule, route: string, interactionId: string): Logger {
    const log = this.loggerFactory(module.name ?? route);
    log.debug({ interactionId, route }, "dispatching interaction");
    return log;
  }
}

function applyGuardExtensions<
  Context extends object,
  Guards extends readonly AnyGuard[] | undefined,
>(context: Context, extension: GuardExtensions<Guards>): Context & GuardExtensions<Guards> {
  return { ...context, ...extension };
}

function resolveSlashRoute(
  root: SlashCommandDefinition,
  interaction: ChatInputCommandInteraction | AutocompleteInteraction,
): SlashCommandDefinition | undefined {
  const groupName = interaction.options.getSubcommandGroup(false);
  const commandName = interaction.options.getSubcommand(false);
  if (!commandName) return root.run || root.autocomplete ? root : undefined;
  if (groupName) {
    return root.groups
      ?.find((group) => group.name === groupName)
      ?.commands.find((command) => command.name === commandName);
  }
  return root.commands?.find((command) => command.name === commandName);
}

function hasSlashRun<Options extends OptionMap, Guards extends readonly AnyGuard[] | undefined>(
  route: SlashCommandDefinition<Options, Guards>,
): route is SlashCommandDefinition<Options, Guards> & {
  run: NonNullable<SlashCommandDefinition<Options, Guards>["run"]>;
} {
  return route.run !== undefined;
}

function extractCommandOptions<Options extends OptionMap>(
  route: SlashCommandDefinition<Options>,
  interaction: ChatInputCommandInteraction,
): OptionValues<Options> {
  const entries = Object.entries(route.options ?? {}).map(([name, descriptor]) => [
    name,
    descriptor.extract(interaction, name),
  ]);
  // SAFETY: every key comes from Options and each value is produced by that key's descriptor.
  return Object.fromEntries(entries) as OptionValues<Options>;
}

function resolveAutocompleteHandler(
  route: SlashCommandDefinition,
  focusedName: string,
): RuntimeAutocompleteHandler | undefined {
  for (const [key, descriptor] of Object.entries(route.options ?? {})) {
    if (descriptor.toJSON(key).name !== focusedName) continue;
    const handler = route.autocomplete?.[key];
    if (!handler) return undefined;
    // SAFETY: key and focused value come from the same autocomplete-enabled option descriptor.
    return handler as RuntimeAutocompleteHandler;
  }
  return undefined;
}

function autocompleteOptions<Options extends OptionMap>(
  route: SlashCommandDefinition<Options>,
  interaction: AutocompleteInteraction,
): AutocompleteOptionValues<Options> {
  const wireValues = new Map<string, string | number | boolean>();
  const visit = (options: readonly CommandInteractionOption[]) => {
    for (const option of options) {
      if (option.value !== undefined) wireValues.set(option.name, option.value);
      if (option.options) visit(option.options);
    }
  };
  visit(interaction.options.data);
  const entries = Object.entries(route.options ?? {}).flatMap(([key, descriptor]) => {
    const value = wireValues.get(descriptor.toJSON(key).name);
    return value === undefined ? [] : [[key, value]];
  });
  // SAFETY: Discord option names and wire values come from this route's declared option map.
  return Object.fromEntries(entries) as AutocompleteOptionValues<Options>;
}

async function parseSelectValues<Schema extends StandardSchemaV1>(
  schema: Schema,
  values: readonly string[],
): Promise<SchemaOutput<Schema>[]> {
  const parsed = [];
  for (const value of values) parsed.push(await parseSchema(schema, value));
  return parsed;
}

function extractFields<Fields extends FieldMap>(
  fields: Fields,
  interaction: ModalSubmitInteraction,
): InferFields<Fields> {
  const entries = Object.entries(fields).map(([name, field]) => [
    name,
    field.extract(interaction, name),
  ]);
  // SAFETY: every key comes from Fields and each value is produced by that key's descriptor.
  return Object.fromEntries(entries) as InferFields<Fields>;
}

async function parseComponentState<Schema extends StandardSchemaV1 | undefined>(
  definition: ComponentDefinitionBase<Schema, readonly AnyGuard[] | undefined>,
  state: JsonValue | undefined,
): Promise<ComponentState<Schema>> {
  if (definition.state) {
    if (state === undefined) throw new Error(`Component ${definition.id} is missing state`);
    const parsed = await parseSchema(definition.state, state);
    // SAFETY: the parsed output comes from this exact component definition's state schema.
    return parsed as ComponentState<Schema>;
  }
  if (state !== undefined) throw new Error(`Component ${definition.id} does not accept state`);
  // SAFETY: definitions without a state schema have undefined component state.
  return undefined as ComponentState<Schema>;
}

function requiredCollectionValue<Value>(value: Value | undefined, kind: string, id: string): Value {
  if (value === undefined) throw new Error(`Discord did not resolve ${kind} ${id}`);
  return value;
}

function componentToken(customId: string): string | undefined {
  if (!customId.startsWith(componentCustomIdPrefix)) return undefined;
  const token = customId.slice(componentCustomIdPrefix.length);
  return /^[a-f0-9]{32}$/.test(token) ? token : undefined;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseInstance(serialized: string): ComponentInstance {
  const cause: unknown = JSON.parse(serialized);
  if (
    !hasProperty(cause, "definitionId", (value): value is string => isPrimitive(value, "string")) ||
    !hasProperty(cause, "shared", (value): value is boolean => isPrimitive(value, "boolean"))
  ) {
    throw new Error("Malformed component instance");
  }

  let ownerId: string | undefined;
  if ("ownerId" in cause) {
    if (!hasProperty(cause, "ownerId", (value): value is string => isPrimitive(value, "string"))) {
      throw new Error("Malformed component owner");
    }
    ownerId = cause.ownerId;
  }

  let state: JsonValue | undefined;
  if ("state" in cause) {
    if (!hasProperty(cause, "state", isJsonValue)) {
      throw new Error("Malformed component state");
    }
    state = cause.state;
  }

  return { definitionId: cause.definitionId, ownerId, shared: cause.shared, state };
}

function isModalResponse(
  response: CompletionResponse,
): response is APIModalInteractionResponseCallbackData {
  if (response === undefined || isPrimitive(response, "string") || isWrappedResponse(response)) {
    return false;
  }
  return "custom_id" in response && "title" in response && "components" in response;
}

// Discord rejects an edit that switches a message to Components V2 without clearing these:
// https://docs.discord.com/developers/resources/message#edit-message
function editedBody(data: InteractionReplyOptions) {
  if ((replyFlags(data.flags) & MessageFlags.IsComponentsV2) === 0) {
    return { content: data.content, embeds: data.embeds };
  }
  return { content: null, embeds: [] };
}

function editResponseData(data: InteractionReplyOptions): InteractionEditReplyOptions {
  return {
    ...editedBody(data),
    allowedMentions: data.allowedMentions,
    files: data.files,
    components: data.components,
    poll: data.poll,
    flags: editableFlags(data.flags),
  };
}

function updateResponseData(data: InteractionReplyOptions): InteractionUpdateOptions {
  return {
    ...editedBody(data),
    allowedMentions: data.allowedMentions,
    files: data.files,
    components: data.components,
    flags: editableFlags(data.flags),
  };
}

function replyFlags(flags: InteractionReplyOptions["flags"]): number {
  if (flags === undefined) return 0;
  // SAFETY: InteractionReplyOptions flags are a strict subset of MessageFlagsResolvable.
  return MessageFlagsBitField.resolve(flags as MessageFlagsResolvable);
}

function editableFlags(
  flags: InteractionReplyOptions["flags"],
): InteractionEditReplyOptions["flags"] {
  if (flags === undefined) return undefined;
  return replyFlags(flags) & (MessageFlags.SuppressEmbeds | MessageFlags.IsComponentsV2);
}

function isAcknowledged(interaction: Interaction): boolean {
  return interaction.isRepliable() && (interaction.deferred || interaction.replied);
}

async function runCleanups(cleanups: readonly ModuleCleanup[]): Promise<unknown[]> {
  const errors: unknown[] = [];
  for (const cleanup of [...cleanups].reverse()) {
    try {
      await cleanup();
    } catch (cause) {
      errors.push(cause);
    }
  }
  return errors;
}

export type { APIApplicationCommand };
