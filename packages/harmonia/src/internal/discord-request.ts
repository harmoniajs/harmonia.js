import { MessageFlags, type APIInteractionResponseCallbackData } from "discord-api-types/v10";
import type { HttpMessage, HttpReply } from "../http-replies.js";
import type { RestFile, RestOptions } from "../rest.js";
import { rejection } from "./rejection.js";
import { hasProperty, isObject, isPrimitive, toError } from "./values.js";

export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type MessageData = APIInteractionResponseCallbackData;

/** A file that's ready to upload. */
export interface Upload extends Omit<RestFile, "data"> {
  data: Blob | RestFile["data"];
}

/** What to send, in the shape that `Rest` takes it. */
export interface Content extends Pick<
  RestOptions,
  "body" | "passThroughBody" | "appendToFormData"
> {
  files?: readonly Upload[];
}

interface RequestOptions {
  /** What the request does, for the error. */
  action: string;
  /** Tries again after a 404, for something Discord might not have created yet. */
  pending?: boolean;
  /** The attempts left. Requests that share these can't multiply each other's retries. */
  retries?: Iterator<number, undefined>;
  /**
   * The longest rate limit to wait out, in milliseconds.
   *
   * @defaultValue 5000, because Workers stop 30 seconds after the first response.
   */
  longestLimit?: number;
  /** The data in the body, to name what Discord rejected. */
  sent?: unknown;
}

/** Discord asks for this format. The build fills in the version. */
const userAgent = `DiscordBot (https://github.com/harmoniajs/harmonia.js, ${process.env.HARMONIA_VERSION ?? "0.0.0"})`;

export interface OutgoingMessage {
  data: MessageData;
  files: readonly Upload[];
}

/** The shortest wait before each new attempt, in milliseconds. */
export const backoff = (): Iterator<number, undefined> => [200, 400, 800, 1600].values();

/** Sends a request, and tries again if Discord is down, busy or can't be reached. */
export async function request(
  send: Send,
  url: string,
  init: RequestInit,
  { action, pending = false, retries = backoff(), longestLimit = 5000, sent }: RequestOptions,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("User-Agent", userAgent);
  while (true) {
    const result = await send(url, { ...init, headers }).catch(toError);
    if (result instanceof Error) {
      if (init.signal?.aborted) throw result;
      await pause(result);
      continue;
    }
    if (result.ok) return result;
    const error = await rejection(action, result, sent);
    const limit = limitOf(result, pending);
    if (limit === undefined || limit > longestLimit) throw error;
    await pause(error, limit);
  }

  /** Waits until the next attempt, or throws the error if none are left. */
  async function pause(error: Error, limit = 0) {
    const { value: delay } = retries.next();
    if (delay === undefined) throw error;
    // Random, so requests that failed together don't all come back together.
    const wait = limit + delay * (1 + Math.random() / 2);
    await new Promise((done) => setTimeout(done, wait));
  }
}

/** How long Discord wants us to wait, or `undefined` if trying again won't help. */
function limitOf({ status, headers }: Response, pending: boolean) {
  if (status >= 500 || (status === 404 && pending)) return 0;
  return status === 429 ? Number(headers.get("Retry-After")) * 1000 : undefined;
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
  if (!switches) return data;
  const { content = null, embeds = [] } = data;
  return Object.assign({}, data, { content, embeds });
}

interface Encoded {
  body?: RequestInit["body"];
  headers?: Record<string, string>;
}

/** Converts the content of a request to what `fetch` sends. */
export function encode(content: Content): Encoded {
  const { body, files = [], passThroughBody, appendToFormData } = content;
  if (files.length) {
    const form = new FormData();
    const fields = appendToFormData ? body : body && { payload_json: JSON.stringify(body) };
    for (const [name, value] of Object.entries(fields ?? {})) form.set(name, String(value));
    for (const [index, { name, data, contentType, key }] of files.entries()) {
      const bytes = data instanceof Blob ? data : new Blob([data], { type: contentType });
      form.set(key ?? `files[${index}]`, bytes, name);
    }
    return { body: form };
  }
  if (passThroughBody) return { body: body as Encoded["body"] };
  if (body === undefined) return {};
  return { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } };
}

function upload(cause: unknown, index: number): Upload {
  const source = isObject(cause) && "attachment" in cause ? cause.attachment : cause;
  const named = hasProperty(cause, "name", (name): name is string => isPrimitive(name, "string"));
  const name = named ? cause.name : `file-${index}`;
  if (source instanceof Blob || source instanceof Uint8Array) return { name, data: source };
  throw new TypeError(`Pass ${name} as a Uint8Array or Blob to send it over HTTP`);
}
