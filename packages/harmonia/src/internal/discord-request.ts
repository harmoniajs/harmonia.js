import { MessageFlags, type APIInteractionResponseCallbackData } from "discord-api-types/v10";
import type { HttpMessage, HttpReply } from "../http-replies.js";
import { hasProperty, isObject, isPrimitive } from "./values.js";

export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type MessageData = APIInteractionResponseCallbackData;

export interface Upload {
  name: string;
  bytes: Blob;
}

interface RequestOptions {
  /** What the request does, for the error. */
  action: string;
  /** Tries again after a 404, for something Discord might not have created yet. */
  pending?: boolean;
}

/** How long to wait before each new attempt, in milliseconds. */
const delays = [200, 400, 800, 1600];

/** The longest rate limit to wait out. Workers stop 30 seconds after the first response. */
const longestLimit = 5000;

export interface OutgoingMessage {
  data: MessageData;
  files: readonly Upload[];
}

/** Sends a request, and tries again if Discord is down, busy or can't be reached. */
export async function request(
  send: Send,
  url: string,
  init: RequestInit,
  { action, pending = false }: RequestOptions,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const delay = delays[attempt];
    const response = await send(url, init).catch((error: unknown) => {
      if (delay === undefined) throw error;
      return undefined;
    });
    if (response?.ok) return response;
    const wait = response ? waitAfter(response, delay, pending) : delay;
    if (wait === undefined) throw new Error(`Discord ${action} failed (${response?.status})`);
    await response?.body?.cancel();
    await new Promise((done) => setTimeout(done, wait));
  }
}

/** How long to wait after a failed request, or `undefined` if trying again won't help. */
function waitAfter({ status, headers }: Response, delay: number | undefined, pending: boolean) {
  if (delay === undefined) return undefined;
  if (status >= 500 || (status === 404 && pending)) return delay;
  const limit = Math.max(delay, Number(headers.get("Retry-After")) * 1000);
  return status === 429 && limit <= longestLimit ? limit : undefined;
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
