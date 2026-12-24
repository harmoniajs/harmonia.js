import {
  MessageFlags,
  type APIModalInteractionResponseCallbackData,
  type InteractionCallbackResponse,
  type InteractionReplyOptions,
  type InteractionResponse,
  type Message,
} from "discord.js";
import type { MountedView, ViewResponse } from "./integrations.js";
import { hasProperty, isPrimitive } from "./internal/values.js";
import type { PagesResponse } from "./page-settings.js";
import type { SentMessage } from "./sent-message.js";

const responseMarker = Symbol("harmonia.response");

/** A reply: text or Discord.js reply options. */
export type ResponseValue = string | InteractionReplyOptions;

/** A private reply. Create one with {@link ephemeral}. */
export interface WrappedResponse {
  readonly [responseMarker]: true;
  /** The reply. */
  readonly data: ResponseValue;
  /** Whether only the user can see the reply. */
  readonly ephemeral: boolean;
}

/** A reply that a handler sent through `send()`, `mount()` or `interaction`. */
export type SentResponse =
  | SentMessage
  | InteractionResponse
  | InteractionCallbackResponse
  | Message
  | MountedView;

/** What a command returns: a reply, a modal, pages, a view, or the reply it already sent. */
export type CommandResponse =
  | ResponseValue
  | WrappedResponse
  | APIModalInteractionResponseCallbackData
  | PagesResponse
  | ViewResponse
  | SentResponse;

/**
 * What a component or an `onError` returns. Nothing leaves a component's message as it is, or passes
 * the error on.
 */
export type ComponentResponse = CommandResponse | void;

/**
 * Makes a reply visible only to the user.
 *
 * @param data - Text or Discord.js reply options.
 * @returns The reply, for a handler or guard to return.
 */
export function ephemeral(data: ResponseValue): WrappedResponse {
  return { [responseMarker]: true, data, ephemeral: true };
}

export function isWrappedResponse(cause: unknown): cause is WrappedResponse {
  return hasProperty(cause, responseMarker, (marker): marker is true => marker === true);
}

export function responseData(
  value: ResponseValue | WrappedResponse,
  forceEphemeral = false,
): InteractionReplyOptions {
  const wrapped = isWrappedResponse(value);
  const data = wrapped ? value.data : value;
  const result: InteractionReplyOptions = isPrimitive(data, "string")
    ? { content: data }
    : { ...data };

  result.allowedMentions ??= { parse: [] };
  if (forceEphemeral || result.ephemeral || (wrapped && value.ephemeral)) {
    delete result.ephemeral;
    result.flags =
      result.flags === undefined ? MessageFlags.Ephemeral : [result.flags, MessageFlags.Ephemeral];
  }

  return result;
}
