import {
  ApplicationCommandType,
  ComponentType,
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
import { isDenied, runGuards } from "../guard-checks.js";
import type { GuardCheck } from "../http-guards.js";
import type { HttpComponent } from "../http-components.js";
import type { HandlerContext, HttpEnv, HttpOwner } from "../http-handlers.js";
import type { Cooldown } from "../http-messages.js";
import { ephemeral, isModal, type HttpResult } from "../http-replies.js";
import {
  isViewResponse,
  type MountedView,
  type ViewDefinition,
  type ViewHandle,
  type ViewInstance,
  type ViewRefusal,
  type ViewResponse,
} from "../integrations.js";
import { createLog, type LoggerFactory } from "../logger.js";
import { readOptions } from "../option-descriptor.js";
import { isPagesResponse, type PagesResponse } from "../page-settings.js";
import { isSentMessage, sentMessage } from "../sent-message.js";
import { findSuggester, readPartialOptions } from "./autocomplete.js";
import type { CommandRegistry } from "./command-registry.js";
import {
  componentKey,
  expired,
  loadComponent,
  mintComponent,
  refusals,
  type Refusal,
} from "./component-state.js";
import { createCooldown, defaultCooldownReply } from "./cooldown.js";
import { createContext } from "./http-bot.js";
import { storeFor } from "./http-config.js";
import type { HttpIdle } from "./http-idle.js";
import type { HttpTasks } from "./http-tasks.js";
import { privately, type ReplyPolicy, type Responder } from "./http-responder.js";
import { httpClick, httpMount, type HttpViews } from "./http-views.js";
import { showPages } from "./pages.js";
import { findRoute } from "./slash-route.js";
import { findModal } from "./translations.js";
import { toError } from "./values.js";

/** Where a command or component is registered. */
interface Registration {
  /** Missing if it was passed to `createHandler()` directly. */
  readonly module?: HttpModule;
  /** The app's guards, then the module's. */
  readonly guards: readonly GuardCheck<HandlerContext>[];
}

interface RegisteredCommand extends Registration {
  readonly definition: HttpCommand;
}

export interface RegisteredComponent extends Registration {
  readonly definition: HttpComponent;
}

export interface HttpApp {
  readonly config: HttpConfig;
  readonly commands: CommandRegistry<RegisteredCommand>;
  readonly components: ReadonlyMap<string, RegisteredComponent>;
  readonly views: ReadonlyMap<string, ViewDefinition>;
  readonly idle: HttpIdle;
  readonly tasks: HttpTasks;
  readonly logger: LoggerFactory;
}

type Submitted = Exclude<APIInteraction, { type: InteractionType.Ping }>;
type Component = APIMessageComponentInteraction | APIModalSubmitInteraction;
type Handled = APIApplicationCommandInteraction | Component;

type SlashData =
  | APIChatInputApplicationCommandInteractionData
  | APIApplicationCommandAutocompleteInteraction["data"];

type Result = HttpResult | void | Promise<HttpResult | void>;

/** A result that's ready to send. */
type Sendable = Exclude<HttpResult, PagesResponse> | void;

/** A command or component, once its types no longer matter. */
interface Handler {
  /** Missing for a component. */
  readonly commandKind?: "slash" | "user" | "message";
  readonly cooldown?: Cooldown;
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

/** Stands in for a component that couldn't be loaded, so the error reaches the app's `onError`. */
const unreadable = (cause: unknown): Route => ({
  name: "harmonia",
  handler: { run() {} },
  read() {
    throw cause;
  },
});

/** Whether an interaction can be from a component. Pages have buttons, and a form to jump to one. */
function isOfType({ type }: HttpComponent, kind: ComponentType | "modal") {
  if (type === "pages") return kind === ComponentType.Button || kind === "modal";
  return type === kind;
}

/** Runs an interaction's handler. Always answers, and never rejects. */
export async function dispatch(
  { config, commands, components, idle, tasks, logger }: HttpApp,
  views: HttpViews,
  interaction: Submitted,
  env: HttpEnv,
  responder: Responder,
): Promise<void> {
  const { id: interactionId } = interaction;
  const userId = interaction.member?.user.id ?? interaction.user?.id;
  const state = storeFor(config, env);
  const { api, bot } = createContext(config, env);
  const scope = views.open({ env, api, state, about: { interactionId } });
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
    const { message } = interaction;
    const runtime = message && scope.find(interaction.data.custom_id);
    if (runtime && userId) {
      const timer = setTimeout(() => responder.defer({ update: true }), 2000);
      const click = httpClick(interaction, message, userId, responder, (reason) =>
        refusal(interaction, reason),
      );
      return runtime.dispatch({ ...click, api, bot }).finally(() => clearTimeout(timer));
    }
    const found = await componentRoute(interaction).catch(unreadable);
    if ("refusal" in found)
      return responder.reply(await refusal(interaction, found.refusal), privately);
    return answer(interaction, found);
  }

  /** What someone sees if they can't use a component or view. */
  async function refusal(interaction: Handled, reason: ViewRefusal) {
    const message = config.messages?.[reason] ?? refusals[reason];
    return message instanceof Function ? message({ env, interaction }) : message;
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
    const found = commands.get(kind, name);
    if (!target || !found) return undefined;
    const { definition: handler, module, guards } = found;
    return { name, module, guards, handler, read: () => ({ target }) };
  }

  function slashRoute({ name, options }: SlashData) {
    const { definition, module, guards } = commands.get("slash", name) ?? {};
    if (!definition) return undefined;
    const found = findRoute<SlashCommand, APIApplicationCommandInteractionDataOption>(
      definition,
      options,
    );
    return found && { ...found, module, guards };
  }

  async function componentRoute(interaction: Component): Promise<Route | Refusal> {
    const { type, data } = interaction;
    const key = componentKey(data.custom_id);
    if (!key) return expired;
    const options = { components, store: state(), logger, interactionId, userId };
    const found = await loadComponent(key, options);
    if ("refusal" in found) return found;
    const kind = type === InteractionType.ModalSubmit ? "modal" : data.component_type;
    if (!isOfType(found.definition, kind)) return expired;
    const { definition, module, guards, claim } = found;
    return {
      name: definition.id,
      module,
      guards,
      handler: definition,
      update: definition.update && !!interaction.message,
      read: async () => ({
        ...(await definition.read(interaction, found.shared)),
        state: found.state,
      }),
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
          api,
          bot,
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
    let policy: ReplyPolicy = { update: route.update, ephemeral };
    const log = createLog(logger(module?.name ?? name), { handler: name, interactionId });
    log.debug("dispatching interaction");

    let context: HandlerContext | undefined;
    let result: Sendable;
    let mounted: ViewInstance | undefined;
    let cooldown: ReturnType<typeof limit>;
    try {
      cooldown = limit();
      context = { ...actions(), ...(await route.read()), interaction, module, log };
      result = await ready(await run(context));
    } catch (cause) {
      const error = toError(cause);
      log.error({ error }, "interaction failed");
      await cooldown?.undo().catch((error: unknown) => {
        log.error({ error }, "failed to reset cooldown");
      });
      // Without a context, the handler's own `onError` would miss what its type promises.
      if (context && (await handles(handler.onError, { ...context, error }))) return;
      const shared = { error, env, api, bot, interaction, module, log };
      if (await handles(module?.onError, shared)) return;
      if (await handles(config.onError, shared)) return;
      return apologize();
    }
    await send(result, policy).catch((error: unknown) => {
      log.error({ error }, "failed to send reply");
      if (!responder.replied) return apologize();
    });

    async function run(context: HandlerContext) {
      const result = await runGuards(guards, handler.guards ?? [], context);
      if (isDenied(result)) return result.reply;
      const wait = await cooldown?.start();
      if (wait) {
        policy = privately;
        const message = cooldown?.reply ?? config.messages?.cooldown ?? defaultCooldownReply;
        return message instanceof Function ? message({ ...wait, env, interaction }) : message;
      }
      if (route.claim && !(await route.claim())) {
        await cooldown?.undo();
        policy = privately;
        return refusal(interaction, "expired");
      }
      if (handler.defer) responder.defer(policy);
      return handler.run({ ...context, guards: result.extension });
    }

    /** Creates the message if a handler returned pages. */
    async function ready(result: HttpResult | void): Promise<Sendable> {
      if (!isPagesResponse(result)) return result;
      return showPages(result, {
        components,
        store: state(),
        userId,
        form: config.messages?.jump,
        createContext(shared) {
          const { make } = actions(shared);
          return { env, api, bot, interaction, log, make };
        },
        defer: () => responder.defer({ update: true }),
        watch(page) {
          const report = (error: unknown) => log.error({ error }, "failed to grey out buttons");
          return idle.start({ ...page, webhook: responder.webhook }, env, report).catch(report);
        },
      });
    }

    /** Creates the handler's cooldown, if it has one. */
    function limit() {
      if (handler.cooldown === undefined) return undefined;
      const { application_id, guild_id, channel } = interaction;
      return createCooldown(handler.cooldown, {
        store: state(),
        owner: [application_id, handler.commandKind ?? "component", name],
        sender: { user: userId, guild: guild_id, channel: channel?.id },
      });
    }

    /** Runs an `onError`. Returns whether it replied, by returning something or mounting a view. */
    async function handles(onError: Handler["onError"], context: object) {
      if (!onError) return false;
      const { replied } = responder;
      try {
        const result = await ready(await onError(context));
        if (result === undefined) return responder.replied !== replied;
        await send(result, { ephemeral });
        return true;
      } catch (error) {
        log.error({ error }, "onError failed");
        return false;
      }
    }

    async function send(result: Sendable, policy: ReplyPolicy) {
      if (result === undefined || isMounted(result) || isSentMessage(result)) return finish(policy);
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

    /** @param everyone - Whether components are shared, unless their options say who owns them. */
    function actions(everyone = false) {
      async function create<Options extends object, Data>(
        definition: HttpComponent<Options, Data>,
        ...[options]: [options?: Options & HttpOwner]
      ) {
        if (components.get(definition.id)?.definition !== definition)
          throw new Error(`Register ${definition.id} in \`components\` before using it`);
        const {
          state: input,
          ownerId,
          shared = everyone && !ownerId,
        }: CreateOptions = options ?? {};
        const owner = { shared, ownerId: shared ? undefined : (ownerId ?? userId) };
        const customId = await mintComponent(state(), definition, input, owner);
        const texts = findModal(config.i18n, definition.id, interaction.locale);
        return definition.build(customId, options ?? ({} as Options), texts);
      }
      const mountHere = <View extends ViewResponse>(view: View) => mount(view, policy);
      const sendHere: HandlerContext["send"] = async (reply) =>
        sentMessage(await responder.sendReply(reply, policy));
      return {
        env,
        api,
        bot,
        make: create,
        open: create,
        mount: mountHere,
        send: sendHere,
        ...tasks.actions(env, state),
      };
    }

    function isMounted(result: NonNullable<Sendable>): result is MountedView {
      return result === mounted;
    }
  }

  async function apologize() {
    const policy = { ephemeral: true };
    await responder.reply("Something went wrong.", policy).catch((cause: unknown) => {
      log.error({ error: toError(cause), interactionId }, "failed to send error reply");
    });
  }
}
