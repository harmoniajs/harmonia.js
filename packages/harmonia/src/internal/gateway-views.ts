import {
  MessageFlags,
  type Client,
  type MessageComponentInteraction,
  type RepliableInteraction,
} from "discord.js";
import {
  ownerOf,
  type Integration,
  type IntegrationRuntime,
  type MountedView,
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
import type { ResponseValue, WrappedResponse } from "../responses.js";
import type { StateStore } from "../store.js";
import { privately, reply, type ReplyPolicy } from "./gateway-responder.js";
import { toError } from "./values.js";

export type GatewayViews = ReturnType<typeof createGatewayViews>;

/** Starts each integration when it's first needed, and keeps it running until the app detaches. */
export function createGatewayViews(
  definitions: ReadonlyMap<string, ViewDefinition>,
  state: StateStore,
  logger: LoggerFactory,
) {
  const runtimes = new Map<Integration, IntegrationRuntime>();
  let client: Client | undefined;

  function runtime(integration: Integration) {
    const existing = runtimes.get(integration);
    if (existing) return existing;
    const attached = client;
    if (!attached) throw new Error("Attach Harmonia before using views");
    const log = logger(integration.name);
    const created = integration.create({
      state,
      views: [...definitions.values()].filter((view) => view.integration === integration),
      resident: true,
      edit: (target, message) => editMessage(attached, target, message),
      report: (cause) => log.error({ error: toError(cause) }, "view failed"),
    });
    runtimes.set(integration, created);
    return created;
  }

  return {
    attach(next: Client) {
      client = next;
      for (const { integration } of definitions.values()) runtime(integration);
    },
    async detach() {
      const running = [...runtimes.values()];
      runtimes.clear();
      client = undefined;
      const results = await Promise.allSettled(running.map((runtime) => runtime.detach()));
      const errors = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (errors.length) throw new AggregateError(errors, "View cleanup failed");
    },
    /** Finds the integration that a control belongs to. */
    runtimeFor(customId: string) {
      const integration = ownerOf(customId, runtimes.keys());
      return integration && runtimes.get(integration);
    },
    async mount<View extends ViewResponse>(view: View, context: ViewMount) {
      const handle = await runtime(view.integration).mount(view, context);
      return handle as MountedView<ViewHandle<View>>;
    },
    async get<Definition extends ViewDefinition>(definition: Definition, id: string) {
      if (definitions.get(viewKey(definition)) !== definition)
        throw new Error(`Register ${definition.id} in module.views before using it`);
      const handle = await runtime(definition.integration).get(definition, id);
      return handle as ViewHandle<Definition> | undefined;
    },
  };
}

export function viewKey({ integration, id }: ViewDefinition) {
  return `${integration.name}:${id}`;
}

export function gatewayMount(interaction: RepliableInteraction, policy: ReplyPolicy): ViewMount {
  const source =
    policy.update && !policy.ephemeral && interaction.isMessageComponent()
      ? interaction
      : undefined;
  return {
    userId: interaction.user.id,
    createdAt: interaction.createdTimestamp,
    ephemeral:
      !!policy.ephemeral ||
      !!interaction.ephemeral ||
      !!source?.message.flags.has(MessageFlags.Ephemeral),
    send(message) {
      if (interaction.replied) throw new Error("Interaction already replied");
      return source ? update(source, message) : send(interaction, message, !!policy.ephemeral);
    },
    async edit(message) {
      await interaction.editReply(message);
    },
  };
}

async function update(
  interaction: MessageComponentInteraction,
  message: ViewMessage,
): Promise<ViewTarget> {
  const payload = { ...message, content: null, embeds: [] };
  if (interaction.deferred) await interaction.editReply(payload);
  else await interaction.update(payload);
  return { channelId: interaction.channelId, messageId: interaction.message.id };
}

async function send(
  interaction: RepliableInteraction,
  message: ViewMessage,
  ephemeral: boolean,
): Promise<ViewTarget> {
  if (interaction.deferred) {
    if (ephemeral && !interaction.ephemeral)
      throw new Error("Cannot mount a private view on a public deferral");
    const { channelId, id } = await interaction.editReply(message);
    return { channelId, messageId: id };
  }
  const result = await interaction.reply({
    ...message,
    flags: ephemeral ? message.flags | MessageFlags.Ephemeral : message.flags,
    withResponse: true,
  });
  const { channelId, id } = result?.resource?.message ?? (await interaction.fetchReply());
  return { channelId, messageId: id };
}

/**
 * Defers the update if loading the view or an earlier click takes too long.
 *
 * @param refusal - Creates what the user sees if they can't use the view.
 */
export function gatewayClick(
  interaction: Extract<RepliableInteraction, MessageComponentInteraction>,
  refusal: (reason: ViewRefusal) => Promise<ResponseValue | WrappedResponse>,
): ViewClick {
  let deferral: Promise<Error | void> | undefined;
  const timer = setTimeout(
    () => {
      deferral = interaction.deferUpdate().then(
        () => {},
        (cause) => new Error("Could not defer the view update", { cause }),
      );
    },
    Math.max(0, interaction.createdTimestamp + 2500 - Date.now()),
  );
  async function acknowledged() {
    clearTimeout(timer);
    const error = await deferral;
    if (error) throw error;
    return interaction.deferred || interaction.replied;
  }
  async function tell(message: ResponseValue | WrappedResponse) {
    await acknowledged();
    await reply(interaction, message, privately);
  }
  return {
    interaction,
    customId: interaction.customId,
    componentType: interaction.componentType,
    userId: interaction.user.id,
    channelId: interaction.channelId,
    messageId: interaction.message.id,
    values: interaction.isAnySelectMenu() ? interaction.values : [],
    async update(message) {
      if (await acknowledged()) await interaction.editReply(message);
      else await interaction.update(message);
    },
    refuse: async (reason) => tell(await refusal(reason)),
    tell,
  };
}

async function editMessage(client: Client, target: ViewTarget, message: ViewMessage) {
  const channel = await client.channels.fetch(target.channelId);
  if (!channel?.isTextBased() || !("messages" in channel))
    throw new Error("The view's channel is unavailable");
  await channel.messages.edit(target.messageId, message);
}
