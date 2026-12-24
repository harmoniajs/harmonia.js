import { hasProperty } from "./internal/values.js";

const sentMarker = Symbol("harmonia.sent");

/** Where a message is. It's plain data, so it fits into the `state` of a task or button. */
export interface MessageTarget {
  /** The channel's ID. */
  readonly channelId: string;
  /** The message's ID. */
  readonly messageId: string;
}

/** A reply that `send()` sent. Return it from the handler, or save it to edit the message later. */
export interface SentMessage extends MessageTarget {
  readonly [sentMarker]: true;
}

export function sentMessage({ channelId, messageId }: MessageTarget): SentMessage {
  return { [sentMarker]: true, channelId, messageId };
}

export function isSentMessage(cause: unknown): cause is SentMessage {
  return hasProperty(cause, sentMarker, (marker): marker is true => marker === true);
}
