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
import type { HttpConfig } from "../http.js";
import type { AutocompleteChoices, HttpCommand, SlashCommand } from "../http-commands.js";
import { isDenied, runGuards, type GuardCheck } from "../http-guards.js";
import type { HttpComponent } from "../http-components.js";
import type { Handler, HandlerContext, HttpEnv, HttpOwner } from "../http-handlers.js";
import { readOptions } from "../option-descriptor.js";
import { ephemeral, isModal, type HttpResult } from "../http-replies.js";
import {
  isViewResponse,
  type MountedView,
  type ViewDefinition,
  type ViewHandle,
  type ViewInstance,
  type ViewResponse,
} from "../integrations.js";
import { findSuggester, readPartialOptions } from "./autocomplete.js";
import type { CommandAvailability, CommandRegistry } from "./command-registry.js";
import {
  componentKey,
  mintComponent,
  parseComponentState,
  parseInstance,
} from "./component-state.js";
import type { ReplyPolicy, Responder } from "./http-responder.js";
import { httpClick, httpMount, type HttpViews } from "./http-views.js";
import { reportTo, storeFor } from "./http-config.js";
import { findRoute } from "./slash-route.js";
import { toError } from "./values.js";

type Guards = readonly GuardCheck<HandlerContext>[] | undefined;

interface RegisteredCommand extends CommandAvailability {
  readonly commandKind: HttpCommand["commandKind"];
  readonly name: string;
  readonly command: HttpCommand;
  readonly guards: Guards;
}

export interface RegisteredComponent {
  readonly definition: HttpComponent;
  readonly guards: Guards;
}

export interface HttpApp {
  readonly config: HttpConfig;
  readonly commands: CommandRegistry<{ definition: RegisteredCommand }>;
  readonly components: ReadonlyMap<string, RegisteredComponent>;
  readonly views: ReadonlyMap<string, ViewDefinition>;
}

type Submitted = Exclude<APIInteraction, { type: InteractionType.Ping }>;

type SlashData =
  | APIChatInputApplicationCommandInteractionData
  | APIApplicationCommandAutocompleteInteraction["data"];

interface CreateOptions {
  ownerId?: string;
  shared?: boolean;
  state?: unknown;
}

const unavailable = ephemeral("This interaction is no longer available.");

/** Runs an interaction's handler. Always answers, and never rejects. */
export async function dispatch(
  { config, commands, components }: HttpApp,
  views: HttpViews,
  interaction: Submitted,
  env: HttpEnv,
  responder: Responder,
): Promise<void> {
  const state = storeFor(config, env);
  const userId = interaction.member?.user.id ?? interaction.user?.id;
  let name = "name" in interaction.data ? interaction.data.name : "component";

  const report = (cause: unknown) => reportTo(config, cause, name, interaction.id);
  const scope = views.open({ env, state, report });
  let mounted: ViewInstance | undefined;

  try {
    switch (interaction.type) {
      case InteractionType.ApplicationCommand:
        return await command(interaction);
      case InteractionType.ApplicationCommandAutocomplete:
        return await autocomplete(interaction);
      default:
        return await component(interaction);
    }
  } catch (cause) {
    report(cause);
    if (!responder.replied) await fail().catch(() => {});
  } finally {
    await scope.close().catch(report);
  }

  function fail() {
    const subject = interaction.type === InteractionType.ApplicationCommand ? "command" : "action";
    return responder.reply(`The ${subject} could not be completed.`, { ephemeral: true });
  }

  function actions(policy: ReplyPolicy) {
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
    async function mount<View extends ViewResponse>(view: View) {
      if (interaction.type === InteractionType.ApplicationCommandAutocomplete || !userId)
        throw new Error("This interaction cannot mount a view");
      const runtime = scope.runtime(view.integration);
      const context = httpMount(interaction, userId, responder, policy);
      mounted = await runtime.mount(view, context);
      return mounted as MountedView<ViewHandle<View>>;
    }
    return { env, make: create, open: create, mount };
  }

  async function command(interaction: APIApplicationCommandInteraction) {
    const { data } = interaction;
    switch (data.type) {
      case ApplicationCommandType.Message: {
        const { command, guards } = commands.get("message", data.name)?.definition ?? {};
        const target = data.resolved?.messages?.[data.target_id];
        if (command?.commandKind !== "message" || !target) break;
        return run(command, { ...actions(command), interaction, target }, guards);
      }
      case ApplicationCommandType.User: {
        const { command, guards } = commands.get("user", data.name)?.definition ?? {};
        const target = data.resolved?.users?.[data.target_id];
        if (command?.commandKind !== "user" || !target) break;
        return run(command, { ...actions(command), interaction, target }, guards);
      }
      case ApplicationCommandType.ChatInput: {
        const found = findSlashRoute(data);
        if (!found) break;
        const { path, command: handler, options: sent } = found.route;
        name = path;
        const options = readOptions(handler.options, { options: sent, resolved: data.resolved });
        return run(handler, { ...actions(handler), interaction, options }, found.guards);
      }
    }
    await responder.reply(ephemeral("This command or its target is unavailable."));
  }

  async function autocomplete(interaction: APIApplicationCommandAutocompleteInteraction) {
    let choices: AutocompleteChoices = [];
    try {
      choices = (await suggest(interaction)) ?? [];
    } catch (cause) {
      report(cause);
    }
    responder.respond({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: choices.slice(0, 25) },
    });
  }

  function suggest(interaction: APIApplicationCommandAutocompleteInteraction) {
    const route = findSlashRoute(interaction.data)?.route;
    const focused = route?.options.find((option) => "focused" in option && option.focused);
    if (!route || !focused) return;
    name = route.path;
    const { options, autocomplete } = route.command;
    const suggester = findSuggester(focused.name, options, autocomplete);
    return suggester?.({
      env,
      interaction,
      value: String(focused.value),
      options: readPartialOptions(options, route.options),
    });
  }

  function findSlashRoute({ name, options }: SlashData) {
    const { command, guards } = commands.get("slash", name)?.definition ?? {};
    if (command?.commandKind !== "slash") return undefined;
    const route = findRoute<SlashCommand, APIApplicationCommandInteractionDataOption>(
      command,
      options,
    );
    return route && { route, guards };
  }

  async function component(
    interaction: APIMessageComponentInteraction | APIModalSubmitInteraction,
  ) {
    const { type, data } = interaction;
    const runtime = type === InteractionType.MessageComponent && scope.find(data.custom_id);
    if (runtime && userId) {
      const timer = setTimeout(() => responder.defer({ update: true }), 2000);
      const click = httpClick(interaction, userId, responder);
      return runtime.dispatch(click).finally(() => clearTimeout(timer));
    }

    const key = componentKey(data.custom_id);
    const saved = key && (await state().get(key));
    if (!saved) return responder.reply(unavailable);
    const instance = parseInstance(saved);
    const { definition, guards } = components.get(instance.definitionId) ?? {};
    const kind = type === InteractionType.ModalSubmit ? "modal" : data.component_type;
    const allowed = instance.shared || instance.ownerId === userId;
    if (definition?.type !== kind || !allowed) return responder.reply(unavailable);

    name = definition.id;
    const context = {
      ...actions({ ...definition, update: definition.update && !!interaction.message }),
      interaction,
      state: await parseComponentState(definition, instance.state),
      ...(await definition.read(interaction)),
    };
    await run(definition, context, guards, async () => {
      return definition.consume !== "once" || (await state().take(key)) !== null;
    });
  }

  async function run<Context extends HandlerContext>(
    handler: Handler<Context> & { update?: boolean },
    context: Context,
    guards: Guards = [],
    claim: () => boolean | Promise<boolean> = () => true,
  ) {
    const { ephemeral } = handler;
    const update = !!handler.update && !!interaction.message;
    let result: HttpResult | void;
    try {
      const guarded = await runGuards([...guards, ...(handler.guards ?? [])], context);
      if (isDenied(guarded)) result = guarded.reply;
      else if (!(await claim())) result = unavailable;
      else {
        if (handler.defer) responder.defer({ update, ephemeral });
        result = await handler.run({ ...context, ...guarded.extension });
      }
    } catch (cause) {
      const error = toError(cause);
      report(error);
      const reply = await Promise.resolve()
        .then(() => handler.onError?.({ ...context, error }))
        .catch(report);
      return reply === undefined ? fail() : responder.reply(reply, { ephemeral });
    }

    if (result === undefined || isMounted(result)) finish(update);
    else if (isViewResponse(result)) await context.mount(result);
    else if (!isModal(result)) await responder.reply(result, { update, ephemeral });
    else if (responder.deferral || responder.replied)
      throw new Error("Open a modal as the first response, without `defer`");
    else responder.respond({ type: InteractionResponseType.Modal, data: result });
  }

  function isMounted(result: HttpResult): result is MountedView {
    return result === mounted;
  }

  /** A handler can finish without a reply if its message can stay as it is. */
  function finish(update: boolean) {
    if (responder.replied) return;
    if (!interaction.message || (responder.deferral && !update))
      throw new Error("Return a reply, a modal or a view");
    responder.defer({ update: true });
  }
}
