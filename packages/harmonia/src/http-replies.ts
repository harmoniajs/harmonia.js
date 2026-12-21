import type {
  APIAllowedMentions,
  APIInteractionResponseCallbackData,
  APIMessageTopLevelComponent,
  APIModalInteractionResponseCallbackData,
  MessageFlags,
} from "discord-api-types/v10";
import type { ViewMessage, ViewResponse } from "./integrations.js";
import { hasProperty, isObject } from "./internal/values.js";

const ephemeralReply = Symbol("harmonia.http.ephemeral");

/** A file to upload with a reply. */
export interface HttpFile {
  name: string;
  attachment: Uint8Array | Blob;
}

/** A message payload in Discord's API format. */
export interface HttpMessage extends Pick<
  APIInteractionResponseCallbackData,
  "content" | "embeds" | "components" | "allowed_mentions"
> {
  files?: readonly HttpFile[];
}

/** A Components V2 message, such as one built with `ui.message()`. */
export interface HttpComponentsReply {
  components: APIMessageTopLevelComponent[];
  flags: MessageFlags.IsComponentsV2;
  allowed_mentions?: APIAllowedMentions;
  files?: readonly HttpFile[];
}

/** A reply: text, a message payload, or a Components V2 message. */
export type HttpReply = string | HttpMessage | HttpComponentsReply | ViewMessage;

/** A reply only the user who ran the command can see. Create one with {@link ephemeral}. */
export interface EphemeralReply {
  readonly [ephemeralReply]: true;
  readonly reply: HttpReply;
}

/** What a handler returns: a reply, a modal from `open()`, or a view. */
export type HttpResult =
  | HttpReply
  | EphemeralReply
  | APIModalInteractionResponseCallbackData
  | ViewResponse
  | void;

/**
 * Marks a reply as visible only to the user who ran the command.
 *
 * @param reply - The reply to send.
 * @returns The reply, marked as ephemeral.
 */
export function ephemeral(reply: HttpReply): EphemeralReply {
  return { [ephemeralReply]: true, reply };
}

export function isEphemeral(reply: HttpResult): reply is EphemeralReply {
  return hasProperty(reply, ephemeralReply, (marker): marker is true => marker === true);
}

export function isModal(
  result: Exclude<HttpResult, ViewResponse>,
): result is APIModalInteractionResponseCallbackData {
  return isObject(result) && "custom_id" in result;
}
