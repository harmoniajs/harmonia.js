import type { APIMessage } from "discord-api-types/v10";
import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { HttpReply } from "../http-replies.js";
import { sentMessage, type MessageTarget } from "../sent-message.js";
import {
  edited,
  encode,
  outgoing,
  request,
  type MessageData,
  type Upload,
} from "./discord-request.js";
import { splitContent } from "./split-content.js";
import { isPrimitive } from "./values.js";

/** Sends a message without an interaction. Text over 2,000 characters continues in more messages. */
export async function sendMessage(
  config: HttpConfig,
  env: HttpEnv,
  channelId: string,
  message: HttpReply,
) {
  const { data, files } = outgoing(message);
  const { allowed_mentions } = data;
  const [content, ...rest] = splitContent(data.content);
  const post = (data: MessageData, files?: readonly Upload[]) => {
    // If Discord sent it but the answer got lost, trying again doesn't send it twice.
    const body = { ...data, nonce: crypto.randomUUID().slice(-25), enforce_nonce: true };
    const init = { method: "POST", ...encode({ body, files }) };
    return requestAsBot(config, env, `/channels/${channelId}/messages`, init, "message");
  };

  const answer = await post({ ...data, content }, files);
  for (const content of rest) await post({ content, allowed_mentions });
  const { id } = (await answer.json()) as APIMessage;
  return sentMessage({ channelId, messageId: id });
}

/** Edits a message without an interaction. */
export async function editMessage(
  config: HttpConfig,
  env: HttpEnv,
  { channelId, messageId }: MessageTarget,
  message: HttpReply,
) {
  const { data, files } = outgoing(message);
  const path = `/channels/${channelId}/messages/${messageId}`;
  const init = { method: "PATCH", ...encode({ body: edited(data), files }) };
  await requestAsBot(config, env, path, init, "message edit");
}

/** @param action - What the request does, for the error. */
function requestAsBot(
  { token, fetch: send = fetch }: HttpConfig,
  env: HttpEnv,
  path: string,
  init: RequestInit,
  action: string,
) {
  if (!token)
    throw new Error("Set `token` in createHandler to send or edit messages without an interaction");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bot ${isPrimitive(token, "string") ? token : token(env)}`);
  return request(send, `https://discord.com/api/v10${path}`, { ...init, headers }, { action });
}
