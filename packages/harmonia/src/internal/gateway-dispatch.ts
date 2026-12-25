import {
  InteractionCallbackResponse,
  InteractionResponse,
  Message,
  type APIModalInteractionResponseCallbackData,
  type AutocompleteInteraction,
  type CommandInteraction,
  type Interaction,
  type MessageComponentInteraction,
  type ModalMessageModalSubmitInteraction,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from "discord.js";
import type { BotContext } from "../bot.js";
import type {
  AnyCommandDefinition,
  AutocompleteChoice,
  AutocompleteContext,
  OptionMap,
} from "../commands.js";
import type { DirectOwnership, OptionalArguments } from "../component-settings.js";
import type {
  AnyComponentDefinition,
  BoundMake,
  BoundOpen,
  ComponentMaker,
  ComponentOpener,
} from "../components.js";
import { isDenied, runGuards } from "../guard-checks.js";
import { allow, deny, type AnyGuard } from "../guards.js";
import type { HandlerContext } from "../handler-context.js";
import {
  isViewResponse,
  type BoundMount,
  type ViewContext,
  type ViewInstance,
  type ViewRefusal,
} from "../integrations.js";
import { createLog, type LoggerFactory } from "../logger.js";
import type { Cooldown, Messages } from "../messages.js";
import type { HarmoniaModule, InteractionErrorHandler } from "../modules.js";
import { readOptions } from "../option-descriptor.js";
import { isPagesResponse, type PagesResponse } from "../page-settings.js";
import { ephemeral, type ComponentResponse, type SentResponse } from "../responses.js";
import { isSentMessage } from "../sent-message.js";
import type { StateStore } from "../store.js";
import { findSuggester, readPartialOptions } from "./autocomplete.js";
import type { CommandRegistry } from "./command-registry.js";
import { componentKey, expired, loadComponent, refusals, type Refusal } from "./component-state.js";
import { createCooldown, defaultCooldownReply } from "./cooldown.js";
import { readerFor } from "./gateway-components.js";
import {
  defer,
  endPage,
  finish,
  privately,
  reply,
  sendReply,
  type ReplyPolicy,
} from "./gateway-responder.js";
import { gatewayClick, gatewayMount, type GatewayViews } from "./gateway-views.js";
import type { IdleTimers } from "./idle-pages.js";
import { showPages } from "./pages.js";
import { findRoute } from "./slash-route.js";
import { isObject, toError } from "./values.js";

export interface RegisteredCommand {
  readonly definition: AnyCommandDefinition;
  readonly module: HarmoniaModule;
}

export interface RegisteredComponent {
  readonly definition: AnyComponentDefinition;
  readonly module: HarmoniaModule;
}

export interface GatewayApp extends Readonly<BotContext> {
  readonly commands: CommandRegistry<RegisteredCommand>;
  readonly components: ReadonlyMap<string, RegisteredComponent>;
  readonly views: GatewayViews;
  readonly timers: IdleTimers;
  readonly state: StateStore;
  readonly logger: LoggerFactory;
  readonly guards?: readonly AnyGuard[];
  readonly messages?: Messages;
  readonly onError?: InteractionErrorHandler;
}

type Response = ComponentResponse | Promise<ComponentResponse>;

/** A response that's ready to send. */
type Sendable = Exclude<ComponentResponse, PagesResponse>;

/** A command or component, once its types no longer matter. */
interface Handler extends ReplyPolicy {
  /** Missing for a component. */
  readonly commandKind?: "slash" | "user" | "message";
  readonly cooldown?: Cooldown;
  readonly defer?: boolean;
  readonly guards?: readonly AnyGuard[];
  readonly onError?: (context: any) => Response;
  run(context: any): Response;
}

type Suggest = (
  context: AutocompleteContext<OptionMap>,
) => readonly AutocompleteChoice[] | Promise<readonly AutocompleteChoice[]>;

/** The handler that an interaction is for. */
interface Route {
  readonly name: string;
  readonly module?: HarmoniaModule;
  readonly handler: Handler;
  /** Reads what only this kind of handler receives, such as `options` or `values`. */
  read(): object | Promise<object>;
  /** Uses up a component that works once. Returns whether it was still there. */
  claim?(): Promise<boolean>;
}

/** Stands in for a component that couldn't be loaded, so the error reaches the app's `onError`. */
const unreadable = (cause: unknown): Route => ({
  name: "harmonia",
  handler: { run() {} },
  read() {
    throw cause;
  },
});

/** Runs the handler that an interaction is for, if it's one of the app's. */
export async function dispatch(app: GatewayApp, interaction: Interaction): Promise<void> {
  if (interaction.isAutocomplete()) return suggest(app, interaction);
  if (interaction.isMessageComponent() || isFromMessage(interaction)) {
    const runtime = app.views.runtimeFor(interaction.customId);
    if (runtime) {
      const click = gatewayClick(interaction, (reason) => refusal(app, interaction, reason));
      const { api, bot } = app;
      return runtime.dispatch({ ...click, context: { api, bot } as ViewContext });
    }
  }
  if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
    const key = componentKey(interaction.customId);
    if (!key) return;
    const route = await componentRoute(app, interaction, key).catch(unreadable);
    if ("refusal" in route)
      await reply(interaction, await refusal(app, interaction, route.refusal), privately);
    else await answer(app, interaction, route);
  } else if (interaction.isCommand()) {
    const route = commandRoute(app, interaction);
    if (route) await answer(app, interaction, route);
  }
}

/** Whether a button of a message opened the modal. */
function isFromMessage(
  interaction: Interaction,
): interaction is ModalMessageModalSubmitInteraction {
  return interaction.isModalSubmit() && interaction.isFromMessage();
}

/** What someone sees if they can't use a component or view. */
async function refusal(
  { messages }: GatewayApp,
  interaction: RepliableInteraction,
  reason: ViewRefusal,
) {
  const message = messages?.[reason] ?? refusals[reason];
  return message instanceof Function ? message({ interaction }) : message;
}

function commandRoute(
  { commands }: GatewayApp,
  interaction: CommandInteraction,
): Route | undefined {
  const { commandName: name } = interaction;
  if (interaction.isChatInputCommand()) {
    const found = commands.get("slash", name);
    const route = found && findRoute(found.definition, interaction.options.data);
    if (!route) return undefined;
    const { path, command } = route;
    const read = () => ({ options: readOptions(command.options, interaction) });
    return { name: path, module: found.module, handler: command, read };
  }
  if (interaction.isUserContextMenuCommand()) {
    const found = commands.get("user", name);
    const read = () => ({ target: interaction.targetUser });
    return found && { name, module: found.module, handler: found.definition, read };
  }
  if (interaction.isMessageContextMenuCommand()) {
    const found = commands.get("message", name);
    const read = () => ({ target: interaction.targetMessage });
    return found && { name, module: found.module, handler: found.definition, read };
  }
  return undefined;
}

async function componentRoute(
  { components, state, logger }: GatewayApp,
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
  key: string,
): Promise<Route | Refusal> {
  const { id: interactionId, user } = interaction;
  const options = { components, store: state, logger, interactionId, userId: user.id };
  const found = await loadComponent(key, options);
  if ("refusal" in found) return found;
  const readInput = readerFor(found.definition, interaction, found.shared);
  if (!readInput) return expired;
  const { definition, module, claim } = found;
  const read = async () => ({ ...(await readInput()), state: found.state });
  return { name: definition.id, module, handler: definition, read, claim };
}

async function suggest(app: GatewayApp, interaction: AutocompleteInteraction) {
  const { api, bot } = app;
  const found = app.commands.get("slash", interaction.commandName);
  if (!found) return;
  const route = findRoute(found.definition, interaction.options.data);
  const focused = route?.options.find((option) => option.focused);
  const { options, autocomplete } = route?.command ?? {};
  const suggester = focused && findSuggester<Suggest>(focused.name, options, autocomplete);
  if (!route || !suggester) return interaction.respond([]);

  try {
    const choices = await suggester({
      api,
      bot,
      interaction,
      options: readPartialOptions(options, route.options),
      value: String(focused.value),
    });
    await interaction.respond(choices.slice(0, 25));
  } catch (cause) {
    const { path: handler } = route;
    const data = { error: toError(cause), handler, interactionId: interaction.id };
    app.logger(found.module.name ?? handler).error(data, "autocomplete failed");
    if (!interaction.responded) await interaction.respond([]);
  }
}

/** Runs a handler and sends its reply, or the reply of the first `onError` that has one. */
async function answer(app: GatewayApp, interaction: RepliableInteraction, route: Route) {
  const { api, bot } = app;
  const { name, module, handler } = route;
  const log = createLog(app.logger(module?.name ?? name), {
    handler: name,
    interactionId: interaction.id,
  });
  log.debug("dispatching interaction");

  let mounted: ViewInstance | undefined;
  let context: HandlerContext<RepliableInteraction> | undefined;
  let response: Sendable;
  let policy: ReplyPolicy = handler;
  let cooldown: ReturnType<typeof limit>;
  try {
    cooldown = limit();
    // `module` is only missing for a component that couldn't be loaded, and then `read()` throws.
    context = {
      ...actions(),
      ...(await route.read()),
      interaction,
      api,
      bot,
      module: module!,
      log,
    };
    response = await ready(await run(context));
  } catch (cause) {
    const error = toError(cause);
    log.error({ error }, "interaction failed");
    await cooldown?.undo().catch((error: unknown) => {
      log.error({ error }, "failed to reset cooldown");
    });
    // Without a context, the handler's own `onError` would miss what its type promises.
    if (context && (await handles(handler.onError, { ...context, error }))) return;
    const shared = { error, interaction, api, bot, module, log };
    if (await handles(module?.onError, shared)) return;
    if (await handles(app.onError, shared)) return;
    return apologize();
  }
  await send(response, policy).catch((error: unknown) => {
    log.error({ error }, "failed to send reply");
    return apologize();
  });

  async function run(context: HandlerContext<RepliableInteraction>) {
    const shared = [...(app.guards ?? []), ...(module?.guards ?? [])];
    const result = await runGuards(shared, handler.guards ?? [], { ...context, allow, deny });
    if (isDenied(result)) return result.reply;
    const wait = await cooldown?.start();
    if (wait) {
      policy = privately;
      const message = cooldown?.reply ?? app.messages?.cooldown ?? defaultCooldownReply;
      return message instanceof Function ? message({ ...wait, interaction }) : message;
    }
    if (route.claim && !(await route.claim())) {
      await cooldown?.undo();
      policy = privately;
      return refusal(app, interaction, "expired");
    }
    if (handler.defer) await defer(interaction, handler);
    return handler.run({ ...context, guards: result.extension });
  }

  /** Creates the message if a handler returned pages. */
  async function ready(response: ComponentResponse): Promise<Sendable> {
    if (!isPagesResponse(response)) return response;
    const { components, state: store, messages } = app;
    const { id: userId } = interaction.user;
    return showPages(response, {
      components,
      store,
      userId,
      form: messages?.jump,
      createContext(shared) {
        const { make } = actions(shared ? { shared } : { ownerId: userId });
        return { interaction, api, bot, log, make };
      },
      defer: () => defer(interaction, { update: true }),
      watch(page) {
        const report = (error: unknown) => log.error({ error }, "failed to grey out buttons");
        app.timers.start(page, () => void endPage(interaction, page).catch(report));
      },
    });
  }

  /** Creates the handler's cooldown, if it has one. */
  function limit() {
    if (handler.cooldown === undefined) return undefined;
    const { applicationId, user, guildId, channelId } = interaction;
    return createCooldown(handler.cooldown, {
      store: app.state,
      owner: [applicationId, handler.commandKind ?? "component", name],
      sender: { user: user.id, guild: guildId, channel: channelId },
    });
  }

  /** Runs an `onError`. Returns whether it replied, by returning something or by itself. */
  async function handles(onError: Handler["onError"], context: object) {
    if (!onError) return false;
    const { deferred, replied } = interaction;
    try {
      const response = await ready(await onError(context));
      if (response === undefined)
        return interaction.deferred !== deferred || interaction.replied !== replied;
      await send(response, { ephemeral: handler.ephemeral, update: false });
      return true;
    } catch (error) {
      log.error({ error }, "onError failed");
      return false;
    }
  }

  async function apologize() {
    const { deferred, replied } = interaction;
    const apology = "Something went wrong.";
    // Everyone already sees that a public deferral is "thinking...", so it can say what happened.
    const isPublic = deferred && !replied && interaction.ephemeral === false;
    await reply(interaction, isPublic ? apology : ephemeral(apology)).catch((error: unknown) =>
      log.error({ error }, "failed to send error reply"),
    );
  }

  async function send(response: Sendable, policy: ReplyPolicy) {
    if (response === undefined || isSent(response)) await finish(interaction);
    else if (isViewResponse(response))
      await app.views.mount(response, gatewayMount(interaction, policy));
    else if (!isModal(response)) await reply(interaction, response, policy);
    else if (!("showModal" in interaction)) throw new Error("This interaction cannot open a modal");
    else await interaction.showModal(response);
  }

  function isSent(response: NonNullable<Sendable>): response is SentResponse {
    return (
      response === mounted ||
      isSentMessage(response) ||
      response instanceof InteractionResponse ||
      response instanceof InteractionCallbackResponse ||
      response instanceof Message
    );
  }

  function actions(owner: DirectOwnership = { ownerId: interaction.user.id }) {
    const make: BoundMake = <Options extends object, Result>(
      definition: ComponentMaker<Options, Result>,
      ...[options]: OptionalArguments<NoInfer<Options>>
    ) => definition.make({ ...(options as Options), ...owner });
    const open: BoundOpen = <Options extends object, Result>(
      definition: ComponentOpener<Options, Result>,
      ...[options]: OptionalArguments<NoInfer<Options>>
    ) => definition.open({ ...(options as Options), ...owner, locale: interaction.locale });
    const mount: BoundMount = async (view) => {
      const handle = await app.views.mount(view, gatewayMount(interaction, handler));
      mounted = handle;
      return handle;
    };
    const send: HandlerContext<RepliableInteraction>["send"] = (response) =>
      sendReply(interaction, response, handler);
    return { make, open, mount, send };
  }
}

function isModal(
  response: NonNullable<Sendable>,
): response is APIModalInteractionResponseCallbackData {
  return isObject(response) && "custom_id" in response;
}
