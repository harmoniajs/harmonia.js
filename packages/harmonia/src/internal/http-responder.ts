import {
  InteractionResponseType,
  MessageFlags,
  type APIInteraction,
  type APIInteractionResponse,
} from "discord-api-types/v10";
import { isEphemeral, type EphemeralReply, type HttpReply } from "../http-replies.js";
import type { ViewTarget } from "../integrations.js";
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

/** Answers one interaction: first in the HTTP response, then through its webhook. */
export function createResponder(interaction: APIInteraction, send: Send) {
  const { application_id: application, token } = interaction;
  const webhook = `https://discord.com/api/v10/webhooks/${application}/${encodeURIComponent(token)}`;
  const { promise: response, resolve } = Promise.withResolvers<Response>();
  let deferral: ReplyPolicy | undefined;
  /** Whether the message that says "thinking..." is gone. */
  let deleted = false;
  let replied = false;

  function respond(body: APIInteractionResponse) {
    resolve(Response.json(body));
  }

  const retries = backoff();

  // Discord answers 404 until it has processed the HTTP response.
  const call = (action: string, path: string, init: RequestInit) =>
    request(send, webhook + path, init, { action, pending: true, retries });

  async function edit(data: MessageData, files?: readonly Upload[]) {
    const init = { method: "PATCH", ...encode(data, files) };
    await call("reply edit", "/messages/@original", init);
  }

  async function remove() {
    await call("reply deletion", "/messages/@original", { method: "DELETE" });
    deleted = true;
  }

  async function followUp(data: MessageData, hidden: boolean, files?: readonly Upload[]) {
    const flags = withVisibility(data.flags, hidden);
    await call("follow-up", "", { method: "POST", ...encode({ ...data, flags }, files) });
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
    const [content, ...rest] = splitContent(data.content);

    if (files.length) defer({ update, ephemeral: hidden });
    if (!deferral && !replied) {
      if (rest.length) throw new RangeError(tooLong);
      replied = true;
      if (update)
        return respond({ type: InteractionResponseType.UpdateMessage, data: edited(data) });
      const flags = withVisibility(data.flags, hidden);
      const type = InteractionResponseType.ChannelMessageWithSource;
      return respond({ type, data: { ...data, flags } });
    }

    const first = { ...data, content };
    const pending = !replied && !deleted && deferral;
    let isPrivate = hidden;
    if (pending && (pending.update ? update : !marked || pending.ephemeral)) {
      await edit(update ? edited(first) : first, files);
      if (pending.update) isPrivate = isOnPrivateMessage(interaction);
    } else {
      // A message can't become private, so this replaces the one that says "thinking...".
      if (pending && !pending.update) await remove();
      await followUp(first, hidden, files);
    }
    replied = true;
    // The rest is as private as the message it continues.
    const { allowed_mentions } = data;
    for (const content of rest) await followUp({ content, allowed_mentions }, isPrivate);
  }

  async function original(): Promise<ViewTarget> {
    const result = await call("reply lookup", "/messages/@original", { method: "GET" });
    const message = await result.json();
    if (!hasProperty(message, "id", isString) || !hasProperty(message, "channel_id", isString))
      throw new Error("Discord returned a reply without an ID");
    return { channelId: message.channel_id, messageId: message.id };
  }

  return {
    webhook,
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

function isOnPrivateMessage(interaction: APIInteraction) {
  const flags = ("message" in interaction && interaction.message?.flags) || 0;
  return (flags & MessageFlags.Ephemeral) !== 0;
}
