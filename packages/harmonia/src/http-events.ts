import {
  ApplicationWebhookEventType,
  type APIChannel,
  type APILobbyMessage,
  type APIMessage,
  type APIWebhookEventBody,
} from "discord-api-types/v10";
import type { BotContext } from "./http-bot.js";
import type { HttpEnv } from "./http-handlers.js";
import type { Log } from "./logger.js";

/** Events Discord can send to the app's Webhook Events URL. */
export const Events = {
  ApplicationAuthorized: ApplicationWebhookEventType.ApplicationAuthorized,
  ApplicationDeauthorized: ApplicationWebhookEventType.ApplicationDeauthorized,
  EntitlementCreate: ApplicationWebhookEventType.EntitlementCreate,
  EntitlementUpdate: ApplicationWebhookEventType.EntitlementUpdate,
  EntitlementDelete: ApplicationWebhookEventType.EntitlementDelete,
  LobbyMessageCreate: "LOBBY_MESSAGE_CREATE",
  LobbyMessageUpdate: "LOBBY_MESSAGE_UPDATE",
  LobbyMessageDelete: "LOBBY_MESSAGE_DELETE",
  GameDirectMessageCreate: "GAME_DIRECT_MESSAGE_CREATE",
  GameDirectMessageUpdate: "GAME_DIRECT_MESSAGE_UPDATE",
  GameDirectMessageDelete: "GAME_DIRECT_MESSAGE_DELETE",
} as const;

/** A value from {@link Events}, such as `APPLICATION_AUTHORIZED`. */
export type EventType = `${(typeof Events)[keyof typeof Events]}`;

// discord-api-types doesn't include the Social SDK webhooks yet.
// https://docs.discord.com/developers/events/webhook-events#social-sdk-message-objects
type LobbyMessage = Omit<APILobbyMessage, "application_id"> & { application_id?: string };

// In-game accounts can get a smaller message with just the channel ID.
type GameMessage = Pick<
  APIMessage,
  "id" | "type" | "channel_id" | "author" | "content" | "timestamp"
> &
  Partial<APIMessage> & { channel?: APIChannel; lobby_id?: string; recipient_id?: string };

type EventData = {
  [Body in APIWebhookEventBody as `${Body["type"]}`]: Body["data"];
} & {
  LOBBY_MESSAGE_CREATE: LobbyMessage;
  LOBBY_MESSAGE_UPDATE: LobbyMessage & Pick<APIMessage, "timestamp" | "edited_timestamp">;
  LOBBY_MESSAGE_DELETE: Pick<LobbyMessage, "id" | "lobby_id">;
  GAME_DIRECT_MESSAGE_CREATE: GameMessage;
  GAME_DIRECT_MESSAGE_UPDATE: GameMessage;
  GAME_DIRECT_MESSAGE_DELETE: GameMessage;
};

/** What a webhook event's `run` receives. */
export interface EventContext<Type extends EventType> extends BotContext {
  /** Discord's `event.data`, typed by the event you registered. */
  data: EventData[Type];
  /** When the event happened, as an ISO timestamp. Deliveries can arrive out of order. */
  timestamp: string;
  /** The app that received the event. */
  applicationId: string;
  /**
   * Sends Discord an empty `204` before `run` finishes. Keep awaiting the remaining work.
   * Later errors are logged, but can't change the response. Calling `ack()` again does nothing.
   */
  ack(): void;
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Logs under the module's name, or the event type. */
  log: Log;
}

/** A handler for one type of webhook event. */
export interface HttpEvent<Type extends EventType = EventType> {
  readonly type: Type;
  /** Finish or call `ack()` within three seconds. If you throw before then, Discord can retry. */
  run(context: EventContext<Type>): void | Promise<unknown>;
}

/**
 * Handles a Discord webhook event. Register it in `events` and subscribe in the developer portal.
 *
 * @example
 * ```ts
 * const installed = event({
 *   type: Events.ApplicationAuthorized,
 *   run({ data, log }) {
 *     log.info({ user: data.user.id }, "app authorized");
 *   },
 * });
 * ```
 */
export function event<Type extends EventType>(definition: HttpEvent<Type>): HttpEvent<Type> {
  return definition;
}
