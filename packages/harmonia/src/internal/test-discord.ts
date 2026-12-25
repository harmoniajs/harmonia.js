import {
  ChannelType,
  InteractionResponseType,
  MessageFlags,
  RESTJSONErrorCodes,
  type APIApplicationCommandOptionChoice,
  type APIAttachment,
  type APIMessage,
  type APIModalInteractionResponseCallbackData,
} from "discord-api-types/v10";
import type { TestBotOptions } from "../test-bot.js";
import { snowflake, type TestServer } from "./test-server.js";

export type TestDiscord = ReturnType<typeof createTestDiscord>;

/** A message as it is now. Edits change it, like they do for someone who's looking at it. */
export interface PostedMessage {
  readonly data: APIMessage;
  /** The contents of its attachments, by ID. */
  readonly files: Map<string, File>;
}

/** An interaction, and what the bot did with it. */
export interface Exchange {
  readonly token: string;
  readonly channelId: string;
  /** The message that the component is on. */
  readonly source?: PostedMessage;
  /** The messages that the bot sent, in order. */
  readonly sent: PostedMessage[];
  /** The message that `@original` stands for, even if the bot deleted it. */
  original?: PostedMessage;
  modal?: APIModalInteractionResponseCallbackData;
  choices?: readonly APIApplicationCommandOptionChoice[];
}

/** What a bot can set on a message. */
interface MessageBody {
  content?: string | null;
  embeds?: APIMessage["embeds"] | null;
  components?: APIMessage["components"] | null;
  attachments?: readonly Partial<APIAttachment>[] | null;
  flags?: MessageFlags;
}

/** A request to Discord, with its body already read. */
export interface DiscordRequest {
  readonly method: string;
  /** The path after `/api/v10`, with the query. */
  readonly path: string;
  readonly body: any;
  readonly files: readonly File[];
}

/** The bot's first response to an interaction. */
export interface BotResponse {
  readonly type: InteractionResponseType;
  readonly data?: any;
}

/** The flags that an edit can set. */
const editable = MessageFlags.SuppressEmbeds | MessageFlags.IsComponentsV2;

export const isPrivate = ({ flags = 0 }: APIMessage) => (flags & MessageFlags.Ephemeral) !== 0;

export function readRequest(url: string, init: RequestInit): DiscordRequest {
  const { method = "GET", body }: { method?: string; body?: unknown } = init;
  const { pathname, search } = new URL(url);
  const path = decodeURIComponent(pathname.replace(/^\/api\/v\d+/, "")) + search;
  if (!(body instanceof FormData))
    return { method, path, body: body ? JSON.parse(String(body)) : undefined, files: [] };
  const parts: unknown[] = [...body.values()];
  const files = parts.filter((part) => part instanceof File);
  const payload = body.get("payload_json");
  return { method, path, body: payload ? JSON.parse(String(payload)) : undefined, files };
}

/** What a test has to do if the bot sends a request that nothing here answers. */
export const unanswered = "Answer it with `onRequest` in testBot()";

/**
 * Creates the part of Discord that a bot replies to. It keeps the messages, so they can change.
 *
 * @param onRequest - Answers the requests that aren't about messages.
 */
export function createTestDiscord(server: TestServer, onRequest?: TestBotOptions["onRequest"]) {
  const messages = new Map<string, PostedMessage>();
  /** The IDs of the messages that the bot deleted. */
  const deleted = new Set<string>();
  /** The messages that aren't replies. */
  const sent: PostedMessage[] = [];
  const exchanges = new Map<string, Exchange & { answered: PromiseWithResolvers<void> }>();

  function open(channelId: string, source?: PostedMessage): Exchange {
    const token = `token-${snowflake()}`;
    const answered = Promise.withResolvers<void>();
    const exchange = { token, channelId, source, sent: [], answered };
    exchanges.set(token, exchange);
    return exchange;
  }

  function post(
    channel_id: string,
    body: MessageBody = {},
    files?: readonly File[],
    id = snowflake(),
  ) {
    const data = server.message({ id, author: server.bot, channel_id, flags: body.flags });
    const message: PostedMessage = { data, files: new Map() };
    messages.set(data.id, message);
    return edit(message, body, files);
  }

  function reply(exchange: Exchange, body?: MessageBody, files?: readonly File[]) {
    const message = post(exchange.channelId, body, files);
    exchange.sent.push(message);
    return message;
  }

  /** Changes what the bot set, and keeps the rest. */
  function edit(message: PostedMessage, body: MessageBody, files: readonly File[] = []) {
    const { data } = message;
    const { content, embeds, components, attachments, flags = 0 } = body;
    if (content !== undefined) data.content = content ?? "";
    if (embeds !== undefined) data.embeds = embeds ?? [];
    if (components !== undefined) data.components = components ?? [];
    if (attachments !== undefined) {
      const kept = new Set(attachments?.map(({ id }) => id));
      data.attachments = data.attachments.filter(({ id }) => kept.has(id));
    }
    for (const file of files) {
      const { name: filename, size, type: content_type } = file;
      const attachment = server.attachment({ filename, size, content_type });
      data.attachments = [...data.attachments, attachment];
      message.files.set(attachment.id, file);
    }
    data.flags = ((data.flags ?? 0) & ~MessageFlags.Loading) | (flags & editable);
    return message;
  }

  function remove(message: PostedMessage | undefined) {
    if (!message) return found(message);
    const { id } = message.data;
    messages.delete(id);
    deleted.add(id);
    for (const list of [sent, ...Array.from(exchanges.values(), ({ sent }) => sent)])
      if (list.includes(message)) list.splice(list.indexOf(message), 1);
    return new Response(null, { status: 204 });
  }

  /** Handles the bot's first response to an interaction. */
  function answer(token: string, { type, data }: BotResponse, files?: readonly File[]) {
    const exchange = exchanges.get(token);
    if (!exchange) return undefined;
    const { source } = exchange;
    switch (type) {
      case InteractionResponseType.ChannelMessageWithSource:
        exchange.original = reply(exchange, data, files);
        break;
      case InteractionResponseType.DeferredChannelMessageWithSource:
        exchange.original = reply(exchange);
        exchange.original.data.flags = (data?.flags ?? 0) | MessageFlags.Loading;
        break;
      case InteractionResponseType.DeferredMessageUpdate:
        exchange.original = source;
        break;
      case InteractionResponseType.UpdateMessage:
        exchange.original = source && edit(source, data, files);
        break;
      case InteractionResponseType.ApplicationCommandAutocompleteResult:
        exchange.choices = data.choices;
        break;
      case InteractionResponseType.Modal:
        exchange.modal = data;
        break;
    }
    exchange.answered.resolve();
    return exchange.original;
  }

  /** Answers a request, or returns nothing if a test has to say what happens. */
  async function request(request: DiscordRequest) {
    const response = await respond(request);
    if (response) return response;
    const { method, path, body } = request;
    const data = (await onRequest?.({ method, path, body })) ?? undefined;
    if (data !== undefined) return Response.json(data);
    return visit(request) ?? (onRequest && new Response(null, { status: 204 }));
  }

  /** Answers a request about replies, direct messages or edits. */
  async function respond({ method, path, body, files }: DiscordRequest) {
    const [, resource, id, token = "", ...rest] = path.replace(/\?.*/, "").split("/");
    if (resource === "interactions" && rest[0] === "callback") {
      const message = answer(token, body, files);
      return Response.json({
        interaction: { id, type: body.type },
        resource: { type: body.type, message: message?.data },
      });
    }
    if (resource === "webhooks") {
      const exchange = exchanges.get(token);
      // Over HTTP, the bot can be faster than its own first response.
      await exchange?.answered.promise;
      if (exchange && method === "POST" && !rest.length) return found(followUp(exchange));
      const messageId = rest[1] === "@original" ? exchange?.original?.data.id : rest[1];
      const message = messages.get(messageId ?? "");
      if (method === "GET") return found(message);
      if (method === "PATCH") return found(message && edit(message, body, files));
      if (method === "DELETE" && exchange) return remove(message);
    }
    if (path === "/users/@me/channels")
      return Response.json(server.directMessages(body.recipient_id));
    const [messageId = "", ...others] = rest;
    if (resource === "channels" && token === "messages" && !others.length) {
      const message = messages.get(messageId);
      // Discord only lets the bot reach private replies through their interaction.
      const reachable = message && !isPrivate(message.data) ? message : undefined;
      if (method === "PATCH") return found(reachable && edit(reachable, body, files));
      // The rest are messages from users, so a test has to say what happens.
      if (!message && !deleted.has(messageId)) return undefined;
      if (method === "GET") return found(reachable);
      if (method === "DELETE") return remove(reachable);
    }
    return undefined;

    /** After a deferral, Discord edits "thinking..." instead of sending another message. */
    function followUp(exchange: Exchange) {
      const original = messages.get(exchange.original?.data.id ?? "");
      const isWaiting = ((original?.data.flags ?? 0) & MessageFlags.Loading) !== 0;
      return original && isWaiting ? edit(original, body, files) : reply(exchange, body, files);
    }
  }

  /** Finds a channel, sends a message there or starts a thread. */
  function visit({ method, path, body, files }: DiscordRequest) {
    const pattern = /^\/channels\/(\d+)(?:\/messages\/(\d+))?(?:\/(messages|threads))?$/;
    const [, channelId, messageId, kind] = pattern.exec(path) ?? [];
    if (!channelId) return undefined;
    if (method === "GET" && !messageId && !kind) return Response.json(server.find(channelId));
    if (method !== "POST" || !kind) return undefined;
    if (kind === "messages") {
      if (!server.accepts(channelId))
        return refuse(403, {
          code: RESTJSONErrorCodes.CannotSendMessagesToThisUser,
          message: "Cannot send messages to this user",
        });
      const message = post(channelId, body, files);
      sent.push(message);
      return Response.json(message.data);
    }
    // A thread has the same ID as the message that it's under, or as the first one in a forum.
    const id = messageId ?? snowflake();
    const { message, ...settings } = body;
    if (message) sent.push(post(id, message, files, id));
    const type = ChannelType.PublicThread;
    return Response.json(server.channel({ type, ...settings, id, parent_id: channelId }));
  }

  return { sent, open, answer, request };
}

function found(message: PostedMessage | undefined) {
  if (message) return Response.json(message.data);
  return refuse(404, { code: RESTJSONErrorCodes.UnknownMessage, message: "Unknown Message" });
}

const refuse = (status: number, reason: { code: RESTJSONErrorCodes; message: string }) =>
  Response.json(reason, { status });
