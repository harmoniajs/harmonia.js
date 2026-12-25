import {
  InteractionResponseType,
  InteractionType,
  MessageFlags,
  type APIApplicationCommandInteraction,
  type APIMessage,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
} from "discord-api-types/v10";
import { readFields } from "../field-descriptor.js";
import type { HttpConfig } from "../http.js";
import type { Bot } from "../http-bot.js";
import { submittedModal } from "../http-components.js";
import type { HttpEnv } from "../http-handlers.js";
import type { EphemeralReply, HttpReply } from "../http-replies.js";
import {
  ownerOf,
  type Integration,
  type IntegrationRuntime,
  type ViewClick,
  type ViewDefinition,
  type ViewHandle,
  type ViewMessage,
  type ViewMount,
  type ViewRefusal,
  type ViewResponse,
  type ViewTarget,
} from "../integrations.js";
import type { LoggerFactory } from "../logger.js";
import type { StateStore } from "../store.js";
import { modalPayload } from "./component-payloads.js";
import { createBot, editMessage } from "./create-bot.js";
import { edited, outgoing } from "./discord-request.js";
import type { DraftContext } from "./drafts.js";
import { storeFor } from "./http-config.js";
import { privately, type ReplyPolicy, type Responder } from "./http-responder.js";
import { createHttpApi } from "./http-rest.js";
import { toError } from "./values.js";

type Interaction =
  | APIApplicationCommandInteraction
  | APIMessageComponentInteraction
  | APIModalSubmitInteraction;

interface Scope {
  env: HttpEnv;
  state(): StateStore;
  /** Goes with every error in the log. */
  about: object;
}

/** Runs integrations for one request, or for the handler's lifetime when it is resident. */
export function createHttpViews(
  config: HttpConfig,
  definitions: ReadonlyMap<string, ViewDefinition>,
  components: DraftContext["components"],
  logger: LoggerFactory,
) {
  const { resident = false, schedule } = config;
  if (resident && config.state instanceof Function)
    throw new Error("A resident handler needs a store, not a function that creates one");
  const views = [...definitions.values()];
  const integrations = new Set(views.map((view) => view.integration));
  const shared = new Map<Integration, IntegrationRuntime>();

  /** Creates what a request or task needs, until it calls `close()`. */
  function open({ env, state, about }: Scope) {
    const api = createHttpApi(config, env, { components, store: state });
    const runtimes = resident ? shared : new Map<Integration, IntegrationRuntime>();
    // A resident view outlives the request that loaded it.
    const source = resident ? undefined : about;

    function runtime(integration: Integration): IntegrationRuntime {
      const existing = runtimes.get(integration);
      if (existing) return existing;
      const created = integration.create({
        state: state(),
        views: views.filter((view) => view.integration === integration),
        resident,
        edit: (target, message) => editMessage(api, target, outgoing(message)),
        schedule: schedule && (async (id, deadline) => schedule(id, deadline, env)),
        report: (cause) =>
          logger(integration.name).error({ error: toError(cause), ...source }, "view failed"),
      });
      runtimes.set(integration, created);
      return created;
    }

    async function mount<View extends ViewResponse>(view: View, context: ViewMount) {
      const handle = await runtime(view.integration).mount(view, context);
      return handle as ViewHandle<View>;
    }

    return {
      api,
      bot: createBot({ api, read: outgoing, mount }),
      runtime,
      mount,
      find(customId: string) {
        const integration = ownerOf(customId, [...integrations, ...runtimes.keys()]);
        return integration && runtime(integration);
      },
      async close() {
        if (!resident) await detach(runtimes);
      },
    };
  }

  const background = (env: HttpEnv, about: object) =>
    open({ env, state: storeFor(config, env), about });

  /** Creates an `api` for other code. */
  const api = (env: HttpEnv) =>
    createHttpApi(config, env, { components, store: storeFor(config, env) });

  return {
    open,
    api,
    /** Creates a `bot` for other code. Without a request, a view closes as soon as it's sent. */
    bot: (env: HttpEnv): Bot =>
      createBot({
        api: api(env),
        read: outgoing,
        async mount(view, context) {
          const scope = background(env, {});
          try {
            return await scope.mount(view, context);
          } finally {
            await scope.close();
          }
        },
      }),
    detach: () => detach(shared),
    async with<Definition extends ViewDefinition>(
      env: HttpEnv,
      definition: Definition,
      id: string,
      run: (handle: ViewHandle<Definition>) => void | Promise<void>,
    ) {
      if (definitions.get(definition.id) !== definition)
        throw new Error(`Register ${definition.id} in \`views\` before using it`);
      const scope = background(env, { view: id });
      try {
        const handle = await scope.runtime(definition.integration).get(definition, id);
        if (handle) await run(handle as ViewHandle<Definition>);
        return handle !== undefined;
      } finally {
        await scope.close();
      }
    },
    async wake(env: HttpEnv, id: string) {
      const scope = background(env, { view: id });
      try {
        for (const integration of integrations) await scope.runtime(integration).wake(id);
      } finally {
        await scope.close();
      }
    },
  };
}

export type HttpViews = ReturnType<typeof createHttpViews>;

async function detach(runtimes: Map<Integration, IntegrationRuntime>) {
  const running = [...runtimes.values()];
  runtimes.clear();
  await Promise.all(running.map((runtime) => runtime.detach()));
}

export function httpMount(
  interaction: Interaction,
  userId: string,
  responder: Responder,
  { update, ephemeral }: ReplyPolicy,
): ViewMount {
  const source = update ? interaction.message : undefined;
  return {
    userId,
    createdAt: Date.now(),
    ephemeral: !!ephemeral || isPrivate(source),
    async send(message) {
      if (responder.replied) throw new Error("Interaction already replied");
      if (!source) return responder.sendReply(message, { ephemeral });
      await responder.reply(message, { update, ephemeral });
      return targetOf(source);
    },
    edit: editWith(responder),
  };
}

/**
 * @param message - The view's message.
 * @param refusal - Creates what the user sees if they can't use the view.
 */
export function httpClick(
  interaction: APIMessageComponentInteraction | APIModalSubmitInteraction,
  message: APIMessage,
  userId: string,
  responder: Responder,
  refusal: (reason: ViewRefusal) => Promise<HttpReply | EphemeralReply>,
): Omit<ViewClick, "context"> {
  const { data } = interaction;
  const { custom_id: customId } = data;
  return {
    ...targetOf(message),
    interaction,
    customId,
    componentType: "component_type" in data ? data.component_type : undefined,
    userId,
    values: "values" in data ? data.values : [],
    read:
      interaction.type === InteractionType.ModalSubmit
        ? (fields) => readFields(fields, submittedModal(interaction))
        : undefined,
    async open(modal) {
      if (responder.deferral) throw new Error("The view took too long to open a modal");
      responder.respond({
        type: InteractionResponseType.Modal,
        data: modalPayload(customId, modal),
      });
    },
    update: (next) => responder.reply(next, { update: true }),
    edit: editWith(responder),
    refuse: async (reason) => responder.reply(await refusal(reason), privately),
    tell: (content) => responder.reply(content, privately),
  };
}

function editWith(responder: Responder) {
  return async (message: ViewMessage) => {
    const { data, files } = outgoing(message);
    await responder.edit(edited(data), files);
  };
}

function targetOf(message: APIMessage): ViewTarget {
  return { channelId: message.channel_id, messageId: message.id };
}

function isPrivate(message: APIMessage | undefined) {
  return ((message?.flags ?? 0) & MessageFlags.Ephemeral) !== 0;
}
