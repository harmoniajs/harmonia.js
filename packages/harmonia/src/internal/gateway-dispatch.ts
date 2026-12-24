import {
  InteractionCallbackResponse,
  InteractionResponse,
  Message,
  type APIModalInteractionResponseCallbackData,
  type AutocompleteInteraction,
  type CommandInteraction,
  type Interaction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from "discord.js";
import type {
  AnyCommandDefinition,
  AutocompleteChoice,
  AutocompleteContext,
  OptionMap,
} from "../commands.js";
import type {
  AnyComponentDefinition,
  BoundMake,
  BoundOpen,
  ComponentMaker,
  ComponentOpener,
  OptionalArguments,
} from "../components.js";
import {
  allow,
  deny,
  isGuardDenied,
  type AnyGuard,
  type GuardBaseContext,
  type GuardCallback,
} from "../guards.js";
import { isViewResponse, type BoundMount, type ViewInstance } from "../integrations.js";
import type { LoggerFactory } from "../logger.js";
import type { HarmoniaModule, InteractionErrorHandler } from "../modules.js";
import { readOptions } from "../option-descriptor.js";
import {
  ephemeral,
  type CommandResponse,
  type ComponentResponse,
  type SentResponse,
} from "../responses.js";
import type { StateStore } from "../store.js";
import { findSuggester, readPartialOptions } from "./autocomplete.js";
import type { CommandRegistry } from "./command-registry.js";
import { componentKey, loadComponent } from "./component-state.js";
import { readerFor } from "./gateway-components.js";
import { defer, finish, reply, type ReplyPolicy } from "./gateway-responder.js";
import { gatewayClick, gatewayMount, type GatewayViews } from "./gateway-views.js";
import { addValues } from "./guard-values.js";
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

export interface GatewayApp {
  readonly commands: CommandRegistry<RegisteredCommand>;
  readonly components: ReadonlyMap<string, RegisteredComponent>;
  readonly views: GatewayViews;
  readonly state: StateStore;
  readonly logger: LoggerFactory;
  readonly guards?: readonly AnyGuard[];
  readonly onError?: InteractionErrorHandler;
}

type Response = ComponentResponse | Promise<ComponentResponse>;

/** A command or component, once its types no longer matter. */
interface Handler extends ReplyPolicy {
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

const unavailable = ephemeral("This interaction is no longer available.");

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
  if (interaction.isMessageComponent()) {
    const runtime = app.views.runtimeFor(interaction.customId);
    if (runtime) return runtime.dispatch(gatewayClick(interaction));
  }
  if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
    const key = componentKey(interaction.customId);
    if (!key) return;
    const route = await componentRoute(app, interaction, key).catch(unreadable);
    if (route) await answer(app, interaction, route);
    else await reply(interaction, unavailable);
  } else if (interaction.isCommand()) {
    const route = commandRoute(app, interaction);
    if (route) await answer(app, interaction, route);
  }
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
): Promise<Route | undefined> {
  const { id: interactionId, user } = interaction;
  const options = { components, store: state, logger, interactionId, userId: user.id };
  const found = await loadComponent(key, options);
  const readInput = found && readerFor(found.definition, interaction);
  if (!readInput) return undefined;
  const { definition, module, claim } = found;
  const read = async () => ({ ...(await readInput()), state: found.state });
  return { name: definition.id, module, handler: definition, read, claim };
}

async function suggest(app: GatewayApp, interaction: AutocompleteInteraction) {
  const found = app.commands.get("slash", interaction.commandName);
  if (!found) return;
  const route = findRoute(found.definition, interaction.options.data);
  const focused = route?.options.find((option) => option.focused);
  const { options, autocomplete } = route?.command ?? {};
  const suggester = focused && findSuggester<Suggest>(focused.name, options, autocomplete);
  if (!route || !suggester) return interaction.respond([]);

  try {
    const choices = await suggester({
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
  const { name, module, handler } = route;
  const log = app.logger(module?.name ?? name);
  const about = { handler: name, interactionId: interaction.id };
  const report = (cause: unknown, message: string) =>
    log.error({ error: toError(cause), ...about }, message);
  log.debug(about, "dispatching interaction");

  let mounted: ViewInstance | undefined;
  let context: GuardBaseContext | undefined;
  let response: ComponentResponse;
  try {
    if (handler.defer) await defer(interaction, handler);
    context = { ...actions(), ...(await route.read()), interaction };
    response = await run(context);
  } catch (cause) {
    const error = toError(cause);
    report(error, "interaction failed");
    // Without a context, the handler's own `onError` would miss what its type promises.
    if (context && (await handles(handler.onError, { ...context, error }))) return;
    const shared = { error, interaction, module };
    if (await handles(module?.onError, shared)) return;
    if (await handles(app.onError, shared)) return;
    return apologize();
  }
  await send(response, handler).catch((cause: unknown) => {
    report(cause, "failed to send reply");
    return apologize();
  });

  async function run(context: GuardBaseContext) {
    const ran: RanChecks = new Map();
    for (const guard of [...(app.guards ?? []), ...(module?.guards ?? [])]) {
      // Its values are dropped, because `run` has no types for them.
      const checked = await runGuards([guard], context, ran);
      if (isGuardDenied(checked)) return checked.response;
    }
    const guarded = await runGuards(handler.guards ?? [], context, ran);
    if (isGuardDenied(guarded)) return guarded.response;
    if (route.claim && !(await route.claim())) return unavailable;
    return handler.run({ ...context, ...guarded.extension });
  }

  /** Runs an `onError`. Returns whether it replied, by returning something or by itself. */
  async function handles(onError: Handler["onError"], context: object) {
    if (!onError) return false;
    const { deferred, replied } = interaction;
    try {
      const response = await onError(context);
      if (response === undefined)
        return interaction.deferred !== deferred || interaction.replied !== replied;
      await send(response, { ephemeral: handler.ephemeral, update: false });
      return true;
    } catch (cause) {
      report(cause, "onError failed");
      return false;
    }
  }

  async function apologize() {
    await reply(interaction, ephemeral("Something went wrong.")).catch((cause: unknown) =>
      report(cause, "failed to send error reply"),
    );
  }

  async function send(response: ComponentResponse, policy: ReplyPolicy) {
    if (response === undefined || isSent(response)) await finish(interaction);
    else if (isViewResponse(response))
      await app.views.mount(response, gatewayMount(interaction, policy));
    else if (!isModal(response)) await reply(interaction, response, policy);
    else if (!("showModal" in interaction)) throw new Error("This interaction cannot open a modal");
    else await interaction.showModal(response);
  }

  function isSent(response: CommandResponse): response is SentResponse {
    return (
      response === mounted ||
      response instanceof InteractionResponse ||
      response instanceof InteractionCallbackResponse ||
      response instanceof Message
    );
  }

  function actions() {
    const ownerId = interaction.user.id;
    const make: BoundMake = <Options extends object, Result>(
      definition: ComponentMaker<Options, Result>,
      ...[options]: OptionalArguments<NoInfer<Options>>
    ) => definition.make({ ...(options as Options), ownerId });
    const open: BoundOpen = <Options extends object, Result>(
      definition: ComponentOpener<Options, Result>,
      ...[options]: OptionalArguments<NoInfer<Options>>
    ) => definition.open({ ...(options as Options), ownerId });
    const mount: BoundMount = async (view) => {
      const handle = await app.views.mount(view, gatewayMount(interaction, handler));
      mounted = handle;
      return handle;
    };
    return { make, open, mount };
  }
}

/** The checks that ran for an interaction, with the values they added. */
type RanChecks = Map<GuardCallback<any, object>, object>;

/** Returns the first denial, or all the values that the guards add. Skips checks that already ran. */
async function runGuards(guards: readonly AnyGuard[], context: GuardBaseContext, ran: RanChecks) {
  let values = {};
  for (const check of new Set(guards.flatMap(({ checks }) => checks))) {
    let added = ran.get(check);
    if (!added) {
      const result = await check({ ...context, ...values, allow, deny });
      if (isGuardDenied(result)) return result;
      added = result.extension;
      ran.set(check, added);
    }
    values = addValues(context, values, added);
  }
  return allow(values);
}

function isModal(response: CommandResponse): response is APIModalInteractionResponseCallbackData {
  return isObject(response) && "custom_id" in response;
}
