import type { ViewHandle, ViewResponse } from "./integrations.js";
import type { MessageTarget } from "./sent-message.js";

/** Any message: what `send()` returned, one from Discord.js, or one from `api`. */
export type AnyMessage =
  | MessageTarget
  | { readonly id: string; readonly channelId: string }
  | { readonly id: string; readonly channel_id: string };

/** Options for a thread. */
export interface ThreadOptions<Message> {
  /** The thread's name. */
  name: string;
  /**
   * Hides the thread from everyone who isn't added to it. Only text channels can have these.
   *
   * @defaultValue false
   */
  private?: boolean;
  /** The first message in the thread. A post in a forum has to have one. */
  message?: Message;
}

/**
 * Sends and changes messages anywhere in Discord. It only needs IDs, so it works in tasks and for
 * servers on another shard.
 *
 * @typeParam Message - What it can send.
 * @typeParam Changes - What it can change.
 */
export interface BotActions<Message, Changes = Message> {
  /**
   * Sends a message to a channel or thread. Nobody gets pinged unless you allow it.
   *
   * @param channelId - The channel's ID.
   * @param message - What to send. Text over 2,000 characters continues in more messages.
   * @returns Where the message is. Save it, and `edit()` can change it later.
   *
   * @example
   * ```ts
   * await bot.send(channelId, "We're live!");
   * ```
   */
  send(channelId: string, message: Message): Promise<MessageTarget>;
  // TypeScript explains mistakes with the last overload, so messages come after views.
  /**
   * Sends a view, such as Solid's `view()`, as a direct message.
   *
   * @param userId - The user's ID.
   * @param view - The view.
   * @returns The view's handle, or `undefined` if the user doesn't accept messages from the bot.
   *
   * @example
   * ```tsx
   * const sent = await bot.dm(userId, survey({ answers: [] }));
   * if (!sent) return "Open your DMs, and I'll send you the survey.";
   * ```
   */
  dm<View extends ViewResponse>(userId: string, view: View): Promise<ViewHandle<View> | undefined>;
  /**
   * Sends a direct message.
   *
   * @param userId - The user's ID.
   * @param message - What to send. Text over 2,000 characters continues in more messages.
   * @returns Where the message is, or `undefined` if the user doesn't accept messages from the bot.
   *
   * @example
   * ```ts
   * const message = await bot.dm(userId, "Your order is on its way.");
   * if (!message) return "Open your DMs, and I'll keep you updated.";
   * ```
   */
  dm(userId: string, message: Message): Promise<MessageTarget | undefined>;
  /**
   * Edits a message that the bot sent. Discord doesn't allow this for private replies.
   *
   * @param message - The message.
   * @param changes - What to change. The rest stays as it is.
   * @returns `false` if the message is gone.
   *
   * @example
   * ```ts
   * const message = await bot.send(channelId, "Voting is open!");
   * await bot.edit(message, "Voting is closed.");
   * ```
   */
  edit(message: AnyMessage, changes: Changes): Promise<boolean>;
  /**
   * Deletes a message.
   *
   * @param message - The message.
   * @returns `false` if it's already gone.
   */
  delete(message: AnyMessage): Promise<boolean>;
  /**
   * Starts a thread in a channel or under a message, or a post in a forum.
   *
   * @param place - The channel's ID, or the message.
   * @param options - The thread's name, or its options.
   * @returns The thread's ID, for `send()`.
   *
   * @example
   * ```ts
   * const ticket = await bot.thread(channelId, { name: "Ticket 12", private: true });
   * await bot.send(ticket, "Someone will be right with you.");
   * ```
   */
  thread(place: string | AnyMessage, options: string | ThreadOptions<Message>): Promise<string>;
  /**
   * Sends a view, such as Solid's `view()`. Everyone can use it, unless it has an `ownerId`.
   *
   * @param channelId - The channel's ID.
   * @param view - The view.
   * @returns The view's handle, to update or end it.
   *
   * @example
   * ```tsx
   * await bot.mount(channelId, poll({ question: "Pizza or pasta?" }));
   * ```
   */
  mount<View extends ViewResponse>(channelId: string, view: View): Promise<ViewHandle<View>>;
}
