import {
  InteractionResponseType,
  MessageFlags,
  type APIInteraction,
  type APIInteractionResponse,
} from "discord-api-types/v10";
import { isEphemeral, type EphemeralReply, type HttpReply } from "../http-replies.js";
import type { ViewTarget } from "../integrations.js";
import {
  edited,
  encode,
  outgoing,
  type MessageData,
  type Send,
  type Upload,
} from "./discord-request.js";
import { hasProperty, isPrimitive } from "./values.js";

export interface ReplyPolicy {
  /** Edit the message that the interaction came from. */
  update?: boolean;
  ephemeral?: boolean;
}

const maximumContent = 2000;

/** Answers one interaction: first in the HTTP response, then through its webhook. */
export function createResponder(interaction: APIInteraction, send: Send) {
  const { application_id: application, token } = interaction;
  const webhook = `https://discord.com/api/v10/webhooks/${application}/${encodeURIComponent(token)}`;
  const { promise: response, resolve } = Promise.withResolvers<Response>();
  let deferral: ReplyPolicy | undefined;
  let replied = false;

  function respond(body: APIInteractionResponse) {
    resolve(Response.json(body));
  }

  // Discord answers 404 until it has processed the HTTP response.
  async function request(action: string, path: string, init: RequestInit) {
    let result = await send(webhook + path, init);
    for (const delay of [200, 400, 800, 1600]) {
      if (result.status !== 404) break;
      await new Promise((done) => setTimeout(done, delay));
      result = await send(webhook + path, init);
    }
    if (!result.ok) throw new Error(`Discord ${action} failed (${result.status})`);
    return result;
  }

  async function edit(data: MessageData, files?: readonly Upload[]) {
    const init = { method: "PATCH", ...encode(data, files) };
    await request("reply edit", "/messages/@original", init);
  }

  async function followUp(data: MessageData, hidden: boolean, files?: readonly Upload[]) {
    const flags = withVisibility(data.flags, hidden);
    await request("follow-up", "", { method: "POST", ...encode({ ...data, flags }, files) });
  }

  function defer({ update, ephemeral }: ReplyPolicy) {
    if (deferral || replied) return;
    deferral = { update, ephemeral };
    if (update) return respond({ type: InteractionResponseType.DeferredMessageUpdate });
    respond({
      type: InteractionResponseType.DeferredChannelMessageWithSource,
      data: { flags: withVisibility(undefined, !!ephemeral) },
    });
  }

  async function reply(value: HttpReply | EphemeralReply, policy: ReplyPolicy = {}) {
    const marked = isEphemeral(value);
    const hidden = marked || !!policy.ephemeral;
    const update = !!policy.update && !marked;
    const { data, files } = outgoing(marked ? value.reply : value);

    if (files.length) defer({ update, ephemeral: hidden });
    if (!deferral && !replied) {
      if (data.content && data.content.length > maximumContent)
        throw new RangeError("Immediate replies cannot exceed 2,000 characters; use defer: true");
      replied = true;
      if (update)
        return respond({ type: InteractionResponseType.UpdateMessage, data: edited(data) });
      const flags = withVisibility(data.flags, hidden);
      const type = InteractionResponseType.ChannelMessageWithSource;
      return respond({ type, data: { ...data, flags } });
    }

    const [content, ...rest] = split(data.content);
    const first = { ...data, content };
    const pending = !replied && deferral;
    if (pending && (pending.update ? update : !marked || pending.ephemeral)) {
      await edit(update ? edited(first) : first, files);
    } else {
      // Discord turns the first follow-up into an edit of a public deferral.
      if (pending && !pending.update) await edit({ content: "Responded privately." });
      await followUp(first, hidden, files);
    }
    replied = true;
    for (const content of rest)
      await followUp({ content, allowed_mentions: data.allowed_mentions }, hidden);
  }

  async function original(): Promise<ViewTarget> {
    const result = await request("reply lookup", "/messages/@original", { method: "GET" });
    const message = await result.json();
    if (!hasProperty(message, "id", isString) || !hasProperty(message, "channel_id", isString))
      throw new Error("Discord returned a reply without an ID");
    return { channelId: message.channel_id, messageId: message.id };
  }

  return {
    response,
    respond,
    defer,
    reply,
    edit,
    original,
    get deferral() {
      return deferral;
    },
    get replied() {
      return replied;
    },
  };
}

export type Responder = ReturnType<typeof createResponder>;

function isString(cause: unknown): cause is string {
  return isPrimitive(cause, "string");
}

function withVisibility(flags: MessageFlags | undefined, hidden: boolean) {
  return (hidden ? (flags ?? 0) | MessageFlags.Ephemeral : flags) || undefined;
}

/** Splits text at Discord's limit without separating surrogate pairs. */
function split(content: string | undefined) {
  const chunks = [];
  let rest = content ?? "";
  while (rest.length > maximumContent) {
    const end = /[\uD800-\uDBFF]/.test(rest.charAt(maximumContent - 1))
      ? maximumContent - 1
      : maximumContent;
    chunks.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...chunks, rest || undefined];
}
