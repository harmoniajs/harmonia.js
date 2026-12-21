import { MessageFlags, type InteractionReplyOptions } from "discord.js";

import { hasProperty, isPrimitive } from "./internal/values.js";

const responseMarker = Symbol("harmonia.response");

/** A reply: text, Discord.js reply options, or nothing if the handler already replied. */
export type ResponseValue = string | InteractionReplyOptions | void;

/** A private reply. Create one with {@link ephemeral}. */
export interface WrappedResponse {
  readonly [responseMarker]: true;
  /** The reply. */
  readonly data: string | InteractionReplyOptions;
  /** Whether only the user can see the reply. */
  readonly ephemeral: boolean;
}

/**
 * Makes a reply visible only to the user.
 *
 * @param data - Text or Discord.js reply options.
 * @returns The reply, for a handler or guard to return.
 */
export function ephemeral(data: string | InteractionReplyOptions): WrappedResponse {
  return { [responseMarker]: true, data, ephemeral: true };
}

export function isWrappedResponse(cause: unknown): cause is WrappedResponse {
  return hasProperty(cause, responseMarker, (marker): marker is true => marker === true);
}

export function responseData(
  value: Exclude<ResponseValue, void> | WrappedResponse,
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
