import { MessageFlags, type InteractionReplyOptions } from "discord.js";

import { hasProperty, isPrimitive } from "./internal/values.js";

const responseMarker = Symbol("harmonia.response");

export type ResponseValue = string | InteractionReplyOptions | void;

export interface WrappedResponse {
  readonly [responseMarker]: true;
  readonly data: string | InteractionReplyOptions;
  readonly ephemeral: boolean;
}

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
