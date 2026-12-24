import {
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteraction,
  type APIApplicationCommandInteractionDataOption,
  type APIChatInputApplicationCommandInteractionData,
  type APIInteraction,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { HttpConfig, HttpModule } from "../http.js";
import type { AutocompleteChoices, HttpCommand, SlashCommand } from "../http-commands.js";
import { isDenied, runGuards, type GuardCheck } from "../http-guards.js";
import type { HttpComponent } from "../http-components.js";
import type { HandlerContext, HttpEnv, HttpOwner } from "../http-handlers.js";
import { ephemeral, isModal, type HttpResult } from "../http-replies.js";
import {
  isViewResponse,
  type MountedView,
  type ViewDefinition,
  type ViewHandle,
  type ViewInstance,
  type ViewResponse,
} from "../integrations.js";
import type { LoggerFactory } from "../logger.js";
import { readOptions } from "../option-descriptor.js";
import { findSuggester, readPartialOptions } from "./autocomplete.js";
import type { CommandAvailability, CommandRegistry } from "./command-registry.js";
import { componentKey, loadComponent, mintComponent } from "./component-state.js";
import { storeFor } from "./http-config.js";
import type { ReplyPolicy, Responder } from "./http-responder.js";
import { httpClick, httpMount, type HttpViews } from "./http-views.js";
import { findRoute } from "./slash-route.js";
import { toError } from "./values.js";

/** Where a command or component is registered. */
interface Registration {
  /** Missing if it was passed to `createHandler()` directly. */
  readonly module?: HttpModule;
  /** The app's guards, then the module's. */
  readonly guards: readonly GuardCheck<HandlerContext>[];
}

interface RegisteredCommand extends CommandAvailability, Registration {
  readonly commandKind: HttpCommand["commandKind"];
  readonly name: string;
  readonly command: HttpCommand;
}

export interface RegisteredComponent extends Registration {
  readonly definition: HttpComponent;
}

export interface HttpApp {
  readonly config: HttpConfig;
  readonly commands: CommandRegistry<{ definition: RegisteredCommand }>;
  readonly components: ReadonlyMap<string, RegisteredComponent>;
  readonly views: ReadonlyMap<string, ViewDefinition>;
  readonly logger: LoggerFactory;
}

type Submitted = Exclude<APIInteraction, { type: InteractionType.Ping }>;
type Component = APIMessageComponentInteraction | APIModalSubmitInteraction;
type Handled = APIApplicationCommandInteraction | Component;

type SlashData =
  | APIChatInputApplicationCommandInteractionData
  | APIApplicationCommandAutocompleteInteraction["data"];

type Result = HttpResult | void | Promise<HttpResult | void>;

/** A command or component, once its types no longer matter. */
interface Handler {
  readonly defer?: boolean;
  readonly ephemeral?: boolean;
  readonly guards?: readonly GuardCheck<any>[];
  readonly onError?: (context: any) => Result;
  run(context: any): Result;
}

/** The handler that an interaction is for. */
interface Route extends Partial<Registration> {
  readonly name: string;
  readonly handler: Handler;
  /** Edits the message that the interaction came from. */
  readonly update?: boolean;
  /** Reads what only this kind of handler receives, such as `options` or `values`. */
  read(): object | Promise<object>;
  /** Uses up a component that works once. Returns whether it was still there. */
  claim?(): Promise<boolean>;
}

interface CreateOptions {
  ownerId?: string;
  shared?: boolean;
  state?: unknown;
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

/** Runs an interaction's handler. Always answers, and never rejects. */
export async function dispatch(
  { config, commands, components, logger }: HttpApp,
  views: HttpViews,
  interaction: Submitted,
  env: HttpEnv,
  responder: Responder,
): Promise<void> {
  const { id: interactionId } = interaction;
  const userId = interaction.member?.user.id ?? interaction.user?.id;
  const state = storeFor(config, env);
  const scope = views.open({ env, state, about: { interactionId } });
  const log = logger("harmonia");

  try {
    await route(interaction);
  } catch (cause) {
    log.error({ error: toError(cause), interactionId }, "dispatch failed");
    if (!responder.replied) await apologize();
  } finally {
    await scope.close().catch((cause: unknown) => {
      log.error({ error: toError(cause), interactionId }, "view cleanup failed");
    });
  }

  async function route(interaction: Submitted) {
    if (interaction.type === InteractionType.ApplicationCommandAutocomplete)
      return suggest(interaction);
    if (interaction.type === InteractionType.ApplicationCommand) {
      const found = commandRoute(interaction);
      if (found) return answer(interaction, found);
      return responder.reply(ephemeral("This command or its target is unavailable."));
    }
    const runtime =
      interaction.type === InteractionType.MessageComponent &&
      scope.find(interaction.data.custom_id);
    if (runtime && userId) {
      const timer = setTimeout(() => responder.defer({ update: true }), 2000);
      const click = httpClick(interaction, userId, responder);
      return runtime.dispatch(click).finally(() => clearTimeout(timer));
    }
    const found = await componentRoute(interaction).catch(unreadable);
    if (found) return answer(interaction, found);
    return responder.reply(unavailable);
  }

  function commandRoute({ data }: APIApplicationCommandInteraction): Route | undefined {
    switch (data.type) {
      case ApplicationCommandType.ChatInput: {
        const found = slashRoute(data);
        if (!found) return undefined;
        const { path, command, options, module, guards } = found;
        const source = { options, resolved: data.resolved };
        const read = () => ({ options: readOptions(command.options, source) });
        return { name: path, module, guards, handler: command, read };
      }
      case ApplicationCommandType.User:
        return targetRoute("user", data.name, data.resolved?.users?.[data.target_id]);
      case ApplicationCommandType.Message:
        return targetRoute("message", data.name, data.resolved?.messages?.[data.target_id]);
      default:
        return undefined;
    }
  }

  function targetRoute(kind: "user" | "message", name: string, target: unknown): Route | undefined {
    const { command, module, guards } = commands.get(kind, name)?.definition ?? {};
    if (!target || !command || command.commandKind === "slash") return undefined;
    return { name, module, guards, handler: command, read: () => ({ target }) };
  }

  function slashRoute({ name, options }: SlashData) {
    const { command, module, guards } = commands.get("slash", name)?.definition ?? {};
    if (command?.commandKind !== "slash") return undefined;
    const found = findRoute<SlashCommand, APIApplicationCommandInteractionDataOption>(
      command,
      options,
    );
    return found && { ...found, module, guards };
  }

  async function componentRoute(interaction: Component): Promise<Route | undefined> {
    const { type, data } = interaction;
    const key = componentKey(data.custom_id);
    if (!key) return undefined;
    const options = { components, store: state(), logger, interactionId, userId };
    const found = await loadComponent(key, options);
    const kind = type === InteractionType.ModalSubmit ? "modal" : data.component_type;
    if (found?.definition.type !== kind) return undefined;
    const { definition, module, guards, claim } = found;
    return {
      name: definition.id,
      module,
      guards,
      handler: definition,
      update: definition.update && !!interaction.message,
      read: async () => ({ ...(await definition.read(interaction)), state: found.state }),
      claim,
    };
  }

  async function suggest(interaction: APIApplicationCommandAutocompleteInteraction) {
    const found = slashRoute(interaction.data);
    const focused = found?.options.find((option) => "focused" in option && option.focused);
    const { options, autocomplete } = found?.command ?? {};
    const suggester = focused && findSuggester(focused.name, options, autocomplete);
    let choices: AutocompleteChoices = [];
    try {
      if (found && suggester)
        choices = await suggester({
          env,
          interaction,
          value: String(focused.value),
          options: readPartialOptions(options, found.options),
        });
    } catch (cause) {
      const handler = found?.path ?? interaction.data.name;
      const error = toError(cause);
      logger(found?.module?.name ?? handler).error(
        { error, handler, interactionId },
        "autocomplete failed",
      );
    }
    responder.respond({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: choices.slice(0, 25) },
    });
  }

  /** Runs a handler and sends its reply, or the reply of the first `onError` that has one. */
  async function answer(interaction: Handled, route: Route) {
    const { name, module, guards = [], handler } = route;
    const { ephemeral } = handler;
    const policy = { update: route.update, ephemeral };
    const log = logger(module?.name ?? name);
    const about = { handler: name, interactionId };
    const report = (cause: unknown, message: string) =>
      log.error({ error: toError(cause), ...about }, message);
    log.debug(about, "dispatching interaction");

    let context: HandlerContext | undefined;
    let result: HttpResult | void;
    let mounted: ViewInstance | undefined;
    try {
      context = { ...actions(), interaction, ...(await route.read()) };
      result = await run(context);
    } catch (cause) {
      const error = toError(cause);
      report(error, "interaction failed");
      // Without a context, the handler's own `onError` would miss what its type promises.
      if (context && (await handles(handler.onError, { ...context, error }))) return;
      const shared = { error, env, interaction, module };
      if (await handles(module?.onError, shared)) return;
      if (await handles(config.onError, shared)) return;
      return apologize();
    }
    await send(result, policy).catch((cause: unknown) => {
      report(cause, "failed to send reply");
      if (!responder.replied) return apologize();
    });

    async function run(context: HandlerContext) {
      const ran = new Map<GuardCheck<any>, object>();
      for (const guard of guards) {
        // Its values are dropped, because `run` has no types for them.
        const checked = await runGuards([guard], context, ran);
        if (isDenied(checked)) return checked.reply;
      }
      const guarded = await runGuards(handler.guards ?? [], context, ran);
      if (isDenied(guarded)) return guarded.reply;
      if (route.claim && !(await route.claim())) return unavailable;
      if (handler.defer) responder.defer(policy);
      return handler.run({ ...context, ...guarded.extension });
    }

    /** Runs an `onError`. Returns whether it replied, by returning something or mounting a view. */
    async function handles(onError: Handler["onError"], context: object) {
      if (!onError) return false;
      const { replied } = responder;
      try {
        const result = await onError(context);
        if (result === undefined) return responder.replied !== replied;
        await send(result, { ephemeral });
        return true;
      } catch (cause) {
        report(cause, "onError failed");
        return false;
      }
    }

    async function send(result: HttpResult | void, policy: ReplyPolicy) {
      if (result === undefined || isMounted(result)) return finish(policy);
      if (isViewResponse(result)) await mount(result, policy);
      else if (!isModal(result)) await responder.reply(result, policy);
      else if (responder.deferral || responder.replied)
        throw new Error("Open a modal as the first response, without `defer`");
      else responder.respond({ type: InteractionResponseType.Modal, data: result });
    }

    /** A handler can finish without a reply if its message can stay as it is. */
    function finish({ update }: ReplyPolicy) {
      if (responder.replied) return;
      if (!interaction.message || (responder.deferral && !update))
        throw new Error("Return a reply, a modal or a view");
      responder.defer({ update: true });
    }

    async function mount<View extends ViewResponse>(view: View, policy: ReplyPolicy) {
      if (!userId) throw new Error("This interaction cannot mount a view");
      const runtime = scope.runtime(view.integration);
      mounted = await runtime.mount(view, httpMount(interaction, userId, responder, policy));
      return mounted as MountedView<ViewHandle<View>>;
    }

    function actions() {
      async function create<Options extends object, Data>(
        definition: HttpComponent<Options, Data>,
        ...[options]: [options?: Options & HttpOwner]
      ) {
        if (components.get(definition.id)?.definition !== definition)
          throw new Error(`Register ${definition.id} in \`components\` before using it`);
        const { state: input, shared = false, ownerId }: CreateOptions = options ?? {};
        const owner = { shared, ownerId: shared ? undefined : (ownerId ?? userId) };
        const customId = await mintComponent(state(), definition, input, owner);
        return definition.build(customId, options ?? ({} as Options));
      }
      const mountHere = <View extends ViewResponse>(view: View) => mount(view, policy);
      return { env, make: create, open: create, mount: mountHere };
    }

    function isMounted(result: HttpResult): result is MountedView {
      return result === mounted;
    }
  }

  async function apologize() {
    const subject = interaction.type === InteractionType.ApplicationCommand ? "command" : "action";
    const reply = `The ${subject} could not be completed.`;
    await responder.reply(reply, { ephemeral: true }).catch((cause: unknown) => {
      log.error({ error: toError(cause), interactionId }, "failed to send error reply");
    });
  }
}
