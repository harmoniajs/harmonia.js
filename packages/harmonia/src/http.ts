import {
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
  MessageFlags,
  type APIApplicationCommandInteraction,
  type APIApplicationCommandOption,
  type APIChatInputApplicationCommandInteractionData,
  type APIInteraction,
  type APIAllowedMentions,
  type APIInteractionResponseCallbackData,
  type APIMessage,
  type APIMessageTopLevelComponent,
  type APIUser,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import { CommandRegistry, type CommandAvailability } from "./internal/command-registry.js";
import { verifyRequest } from "./internal/discord-signature.js";
import { isObject, isPrimitive } from "./internal/values.js";

export { ApplicationIntegrationType, InteractionContextType } from "discord-api-types/v10";
export { ui } from "./ui.js";
export type { Color, ContainerOptions, EmbedOptions, LinkOptions } from "./ui.js";

/** A Components V2 message, such as one built with `ui.message()`. */
export interface HttpComponentsReply {
  components: APIMessageTopLevelComponent[];
  flags: MessageFlags.IsComponentsV2;
  allowed_mentions?: APIAllowedMentions;
}

export type HttpReply =
  | string
  | Pick<APIInteractionResponseCallbackData, "content" | "embeds" | "allowed_mentions">
  | HttpComponentsReply;

export interface HttpContext<Env> {
  env: Env;
  interaction: APIApplicationCommandInteraction;
}

interface Route<Env, Fields> extends CommandAvailability {
  name: string;
  defer?: boolean;
  ephemeral?: boolean;
  run(context: HttpContext<Env> & Fields): HttpReply | Promise<HttpReply>;
}

export type HttpCommand<Env> =
  | (Route<Env, { target: APIMessage }> & { commandKind: "message" })
  | (Route<Env, { target: APIUser }> & { commandKind: "user" })
  | (Route<
      Env,
      { options: NonNullable<APIChatInputApplicationCommandInteractionData["options"]> }
    > & {
      commandKind: "slash";
      description: string;
      options?: readonly APIApplicationCommandOption[];
    });

type Send = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpConfig<Env> {
  publicKey: string | ((env: Env) => string);
  commands: readonly HttpCommand<Env>[];
  onError?: (event: { error: unknown; interactionId: string; command: string }) => void;
  fetch?: Send;
}

interface ExecutionContext {
  waitUntil(task: Promise<void>): void;
}

function serialize<Env>(command: HttpCommand<Env>): RESTPostAPIApplicationCommandsJSONBody {
  const { name } = command;
  if (command.commandKind === "message") return { name, type: ApplicationCommandType.Message };
  if (command.commandKind === "user") return { name, type: ApplicationCommandType.User };
  return {
    name,
    type: ApplicationCommandType.ChatInput,
    description: command.description,
    options: [...(command.options ?? [])],
  };
}

function message(reply: HttpReply): APIInteractionResponseCallbackData {
  if (!isObject(reply)) return { content: reply, allowed_mentions: { parse: [] } };
  const allowed_mentions = reply.allowed_mentions ?? { parse: [] };
  if ("components" in reply) {
    return { components: reply.components, flags: MessageFlags.IsComponentsV2, allowed_mentions };
  }
  return { content: reply.content, embeds: reply.embeds, allowed_mentions };
}

function immediate(reply: HttpReply, ephemeral = true) {
  const data = message(reply);
  if (data.content && data.content.length > 2000)
    throw new RangeError("Immediate replies cannot exceed 2,000 characters; use defer: true");
  const flags = (data.flags ?? 0) | (ephemeral ? MessageFlags.Ephemeral : 0);
  return Response.json({
    type: InteractionResponseType.ChannelMessageWithSource,
    data: { ...data, flags: flags || undefined },
  });
}

async function completeDeferred(
  send: Send,
  interaction: APIApplicationCommandInteraction,
  reply: HttpReply,
  ephemeral: boolean,
) {
  const url = `https://discord.com/api/v10/webhooks/${interaction.application_id}/${encodeURIComponent(interaction.token)}`;
  const headers = { "Content-Type": "application/json" };
  const data = message(reply);
  let remaining = data.content ?? "";
  function nextChunk() {
    // Keep surrogate pairs together at Discord's 2,000-character boundary.
    const end =
      remaining.length > 2000 && /[\uD800-\uDBFF]/.test(remaining.charAt(1999)) ? 1999 : 2000;
    const chunk = remaining.slice(0, end);
    remaining = remaining.slice(end);
    return chunk;
  }
  if (remaining) data.content = nextChunk();
  const edit = () =>
    send(`${url}/messages/@original`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(data),
    });
  let response = await edit();
  // A fast handler can finish before Discord has recorded the deferred response.
  for (const delay of [200, 400, 800]) {
    if (response.status !== 404) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    response = await edit();
  }
  if (!response.ok) throw new Error(`Discord reply edit failed (${response.status})`);
  while (remaining) {
    const followup = await send(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        content: nextChunk(),
        allowed_mentions: data.allowed_mentions,
        flags: ephemeral ? MessageFlags.Ephemeral : undefined,
      }),
    });
    if (!followup.ok) throw new Error(`Discord follow-up failed (${followup.status})`);
  }
}

export function createHandler<Env = void>(config: HttpConfig<Env>) {
  const registry = new CommandRegistry<{ definition: HttpCommand<Env> }>();
  for (const definition of config.commands) registry.add({ definition });

  function resolve(context: HttpContext<Env>) {
    const { data } = context.interaction;
    switch (data.type) {
      case ApplicationCommandType.Message: {
        const route = registry.get("message", data.name)?.definition;
        const target = data.resolved?.messages?.[data.target_id];
        if (route?.commandKind === "message" && target)
          return { route, run: () => route.run({ ...context, target }) };
        break;
      }
      case ApplicationCommandType.User: {
        const route = registry.get("user", data.name)?.definition;
        const target = data.resolved?.users?.[data.target_id];
        if (route?.commandKind === "user" && target)
          return { route, run: () => route.run({ ...context, target }) };
        break;
      }
      case ApplicationCommandType.ChatInput: {
        const route = registry.get("slash", data.name)?.definition;
        if (route?.commandKind === "slash")
          return { route, run: () => route.run({ ...context, options: data.options ?? [] }) };
      }
    }
  }

  async function handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method !== "POST")
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const key = isPrimitive(config.publicKey, "string") ? config.publicKey : config.publicKey(env);
    const body = await verifyRequest(request, key);
    if (!body) return new Response(null, { status: 401 });

    let interaction: APIInteraction;
    try {
      interaction = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (interaction?.type === InteractionType.Ping)
      return Response.json({ type: InteractionResponseType.Pong });
    if (
      interaction?.type !== InteractionType.ApplicationCommand ||
      !interaction.data ||
      !interaction.application_id ||
      !interaction.token ||
      !interaction.id
    )
      return new Response(null, { status: 400 });

    const result = resolve({ env, interaction });
    if (!result) return immediate("This command or its target is unavailable.");
    const { route, run } = result;
    const report = (cause: unknown) => {
      const event = { command: route.name, interactionId: interaction.id };
      if (config.onError) config.onError({ ...event, error: cause });
      else console.error("Discord command failed", event);
    };
    const failure = "The command could not be completed.";
    if (!route.defer) {
      try {
        return immediate(await run(), route.ephemeral ?? false);
      } catch (error) {
        report(error);
        return immediate(failure);
      }
    }

    const task = Promise.resolve()
      .then(run)
      .catch((cause) => {
        report(cause);
        return failure;
      })
      .then((reply) =>
        completeDeferred(config.fetch ?? fetch, interaction, reply, route.ephemeral ?? false),
      );
    ctx.waitUntil(task.catch(report));
    return Response.json({
      type: InteractionResponseType.DeferredChannelMessageWithSource,
      data: { flags: route.ephemeral ? MessageFlags.Ephemeral : undefined },
    });
  }

  return { fetch: handle, commandData: () => registry.serialize(serialize) };
}
