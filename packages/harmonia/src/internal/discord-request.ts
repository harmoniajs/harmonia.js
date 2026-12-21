import { MessageFlags, type APIInteractionResponseCallbackData } from "discord-api-types/v10";
import type { HttpMessage, HttpReply } from "../http-replies.js";
import { hasProperty, isObject, isPrimitive } from "./values.js";

export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type MessageData = APIInteractionResponseCallbackData;

export interface Upload {
  name: string;
  bytes: Blob;
}

export interface OutgoingMessage {
  data: MessageData;
  files: readonly Upload[];
}

export function outgoing(reply: HttpReply): OutgoingMessage {
  if (!isObject(reply))
    return { data: { content: reply, allowed_mentions: { parse: [] } }, files: [] };
  if ("allowedMentions" in reply) {
    const { allowedMentions, files, ...data } = reply;
    const { repliedUser, ...mentions } = allowedMentions;
    const allowed_mentions = { ...mentions, replied_user: repliedUser };
    return outgoing({ ...data, allowed_mentions, files } as HttpMessage);
  }
  const { files, ...data } = reply;
  return {
    data: { ...data, allowed_mentions: data.allowed_mentions ?? { parse: [] } },
    files: files?.map(upload) ?? [],
  };
}

/** Discord rejects an edit that switches a message to Components V2 without clearing these. */
export function edited(data: MessageData): MessageData {
  const switches = ((data.flags ?? 0) & MessageFlags.IsComponentsV2) !== 0;
  return switches ? Object.assign({ content: null, embeds: [] }, data) : data;
}

export function encode(data: MessageData, files: readonly Upload[] = []): RequestInit {
  const json = JSON.stringify(data);
  if (!files.length) return { body: json, headers: { "Content-Type": "application/json" } };
  const body = new FormData();
  body.set("payload_json", json);
  for (const [index, { name, bytes }] of files.entries()) body.set(`files[${index}]`, bytes, name);
  return { body };
}

function upload(cause: unknown, index: number): Upload {
  const source = isObject(cause) && "attachment" in cause ? cause.attachment : cause;
  const named = hasProperty(cause, "name", (name): name is string => isPrimitive(name, "string"));
  const name = named ? cause.name : `file-${index}`;
  if (source instanceof Blob) return { name, bytes: source };
  if (source instanceof Uint8Array) return { name, bytes: new Blob([new Uint8Array(source)]) };
  throw new TypeError(`Pass ${name} as a Uint8Array or Blob to send it over HTTP`);
}
