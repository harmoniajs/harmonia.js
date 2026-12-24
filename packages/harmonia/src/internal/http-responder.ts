import {
  InteractionResponseType,
  MessageFlags,
  type APIInteraction,
  type APIInteractionResponse,
} from "discord-api-types/v10";
import { isEphemeral, type EphemeralReply, type HttpReply } from "../http-replies.js";
import type { MessageTarget } from "../sent-message.js";
import {
  backoff,
  edited,
  encode,
  outgoing,
  request,
  type MessageData,
  type Send,
  type Upload,
} from "./discord-request.js";
import { splitContent, tooLong } from "./split-content.js";
import { hasProperty, isPrimitive } from "./values.js";

export interface ReplyPolicy {
  /** Edit the message that the interaction came from. */
  update?: boolean;
  ephemeral?: boolean;
}

export const privately: ReplyPolicy = { ephemeral: true, update: false };

const api = "https://discord.com/api/v10";

/** Answers one interaction: first in the HTTP response, then through its webhook. */
export function createResponder(interaction: APIInteraction, send: Send) {
  const { id, application_id: application } = interaction;
  const token = encodeURIComponent(interaction.token);
  const webhook = `${api}/webhooks/${application}/${token}`;
  const { promise: response, resolve } = Promise.withResolvers<Response>();
  let deferral: ReplyPolicy | undefined;
  /** Whether the message that says "thinking..." is gone. */
  let deleted = false;
  let replied = false;

  function respond(body: APIInteractionResponse) {
    resolve(Response.json(body));
  }

  const retries = backoff();

  /** Sends the first response as its own request, because Discord answers that with the message. */
  async function callback(body: APIInteractionResponse) {
    const url = `${api}/interactions/${id}/${token}/callback?with_response=true`;
    const init = { method: "POST", ...encode(body) };
    const answer = await request(send, url, init, { action: "reply", retries });
    resolve(new Response(null, { status: 202 }));
    return answer;
  }

  // Discord answers 404 until it has processed the HTTP response.
  const call = (action: string, path: string, init: RequestInit) =>
    request(send, webhook + path, init, { action, pending: true, retries });

  function edit(data: MessageData, files?: readonly Upload[]) {
    const init = { method: "PATCH", ...encode(data, files) };
    return call("reply edit", "/messages/@original", init);
  }

  async function remove() {
    await call("reply deletion", "/messages/@original", { method: "DELETE" });
    deleted = true;
  }

  function followUp(data: MessageData, hidden: boolean, files?: readonly Upload[]) {
    const flags = withVisibility(data.flags, hidden);
    return call("follow-up", "", { method: "POST", ...encode({ ...data, flags }, files) });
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

  /** @param first - Sends the reply if it's the first response. */
  async function deliver<Answer>(
    value: HttpReply | EphemeralReply,
    policy: ReplyPolicy,
    first: (body: APIInteractionResponse) => Answer,
  ) {
    const marked = isEphemeral(value);
    const hidden = marked || !!policy.ephemeral;
    const update = !!policy.update && !marked;
    const { data, files } = outgoing(marked ? value.reply : value);
    const [content, ...rest] = splitContent(data.content);

    if (files.length) defer({ update, ephemeral: hidden });
    if (!deferral && !replied) {
      if (rest.length) throw new RangeError(tooLong);
      const flags = withVisibility(data.flags, hidden);
      const body: APIInteractionResponse = update
        ? { type: InteractionResponseType.UpdateMessage, data: edited(data) }
        : { type: InteractionResponseType.ChannelMessageWithSource, data: { ...data, flags } };
      replied = true;
      try {
        return await first(body);
      } catch (error) {
        // Then the HTTP response can still say that something went wrong.
        replied = false;
        throw error;
      }
    }

    const start = { ...data, content };
    const pending = !replied && !deleted && deferral;
    let isPrivate = hidden;
    let answer;
    if (pending && (pending.update ? update : !marked || pending.ephemeral)) {
      answer = await edit(update ? edited(start) : start, files);
      if (pending.update) isPrivate = isOnPrivateMessage(interaction);
    } else {
      // A message can't become private, so this replaces the one that says "thinking...".
      if (pending && !pending.update) await remove();
      answer = await followUp(start, hidden, files);
    }
    replied = true;
    // The rest is as private as the message it continues.
    const { allowed_mentions } = data;
    for (const content of rest) await followUp({ content, allowed_mentions }, isPrivate);
    return answer;
  }

  async function reply(value: HttpReply | EphemeralReply, policy: ReplyPolicy = {}) {
    await deliver(value, policy, respond);
  }

  /** Sends a reply, and returns where it is. */
  async function sendReply(value: HttpReply | EphemeralReply, policy: ReplyPolicy) {
    const answer = await deliver(value, policy, callback);
    const body: any = await answer.json();
    // Only the answer to a first response has more than the message.
    return targetOf(body.resource?.message ?? body);
  }

  async function original() {
    const answer = await call("reply lookup", "/messages/@original", { method: "GET" });
    return targetOf(await answer.json());
  }

  return {
    webhook,
    response,
    respond,
    defer,
    reply,
    edit,
    sendReply,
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

function targetOf(message: unknown): MessageTarget {
  if (!hasProperty(message, "id", isString) || !hasProperty(message, "channel_id", isString))
    throw new Error("Discord returned a reply without an ID");
  return { channelId: message.channel_id, messageId: message.id };
}

function isString(cause: unknown): cause is string {
  return isPrimitive(cause, "string");
}

function withVisibility(flags: MessageFlags | undefined, hidden: boolean) {
  return (hidden ? (flags ?? 0) | MessageFlags.Ephemeral : flags) || undefined;
}

function isOnPrivateMessage(interaction: APIInteraction) {
  const flags = ("message" in interaction && interaction.message?.flags) || 0;
  return (flags & MessageFlags.Ephemeral) !== 0;
}
