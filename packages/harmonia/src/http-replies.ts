import type {
  APIAllowedMentions,
  APIInteractionResponseCallbackData,
  APIMessageTopLevelComponent,
  APIModalInteractionResponseCallbackData,
  MessageFlags,
} from "discord-api-types/v10";
import type { MountedView, ViewMessage, ViewResponse } from "./integrations.js";
import { hasProperty, isObject } from "./internal/values.js";
import type { PagesResponse } from "./page-settings.js";
import type { SentMessage } from "./sent-message.js";

const ephemeralReply = Symbol("harmonia.http.ephemeral");

/** A file to upload with a reply. */
export interface HttpFile {
  /** The file's name, with its extension. */
  name: string;
  /** The file's contents. */
  attachment: Uint8Array | Blob;
}

/** A message in Discord's API format. */
export interface HttpMessage extends Pick<
  APIInteractionResponseCallbackData,
  "content" | "embeds" | "components" | "allowed_mentions"
> {
  /** Files to upload. */
  files?: readonly HttpFile[];
}

/** A Components V2 message, such as one from `ui.message()`. */
export interface HttpComponentsReply {
  /** The message's top-level components. */
  components: APIMessageTopLevelComponent[];
  /** Marks the message as Components V2. */
  flags: MessageFlags.IsComponentsV2;
  /** Who the message can notify. Nobody by default. */
  allowed_mentions?: APIAllowedMentions;
  /** Files to upload. */
  files?: readonly HttpFile[];
}

/** A reply: text, a message, or a Components V2 message. */
export type HttpReply = string | HttpMessage | HttpComponentsReply | ViewMessage;

/** A private reply. Create one with {@link ephemeral}. */
export interface EphemeralReply {
  readonly [ephemeralReply]: true;
  /** The reply. */
  readonly reply: HttpReply;
}

/** What a handler returns: a reply, a modal, pages, a view, or what it already sent. */
export type HttpResult =
  | HttpReply
  | EphemeralReply
  | APIModalInteractionResponseCallbackData
  | PagesResponse
  | ViewResponse
  | MountedView
  | SentMessage;

/**
 * Makes a reply visible only to the user.
 *
 * @param reply - The reply.
 * @returns The reply, for a handler or guard to return.
 */
export function ephemeral(reply: HttpReply): EphemeralReply {
  return { [ephemeralReply]: true, reply };
}

export function isEphemeral(reply: HttpReply | EphemeralReply): reply is EphemeralReply {
  return hasProperty(reply, ephemeralReply, (marker): marker is true => marker === true);
}

export function isModal(
  result: Exclude<HttpResult, PagesResponse | ViewResponse | MountedView | SentMessage>,
): result is APIModalInteractionResponseCallbackData {
  return isObject(result) && "custom_id" in result;
}
