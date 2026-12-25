import type { ApiContext } from "./api.js";
import type { ComponentState } from "./component-settings.js";
import type { Duration } from "./duration.js";
import type { HttpEnv } from "./http-handlers.js";
import type { HttpReply } from "./http-replies.js";
import type { Log } from "./logger.js";
import type { StandardSchemaV1 } from "./schema.js";
import type { MessageTarget, SentMessage } from "./sent-message.js";
import type { TaskOptions } from "./task-settings.js";

/** Schedules and cancels tasks. Every handler, guard and task receives these. */
export interface TaskActions {
  /**
   * Runs a task later, even if the bot restarts before that.
   *
   * @param task - The definition, registered in `tasks`.
   * @param options - When to run it, and its state if it has a schema.
   * @returns The scheduled task's ID, for `cancel()`.
   */
  schedule: <Schema extends StandardSchemaV1 | undefined>(
    task: HttpTask<Schema>,
    options: TaskOptions<Schema>,
  ) => Promise<string>;
  /**
   * Cancels a scheduled task, or what's left of its retries. If it's running, it can still finish.
   *
   * @param id - What `schedule()` returned.
   * @returns `false` if it's running, done or already cancelled.
   */
  cancel: (id: string) => Promise<boolean>;
}

/** What a task's `run` receives. */
export interface TaskContext<Schema extends StandardSchemaV1 | undefined>
  extends TaskActions, ApiContext {
  /** The `env` passed to `wake()`, or to `attach()` if the handler is `resident`. */
  env: HttpEnv;
  /** The data saved by `schedule()`, or `undefined` if there's no schema. */
  state: ComponentState<Schema>;
  /** Logs under the module's name, with the task's name and ID. */
  log: Log;
  /**
   * Sends a message to a channel or thread. Needs the bot `token` in `createHandler()`. Nobody gets
   * pinged unless you set `allowed_mentions`.
   *
   * @param channelId - The channel's ID.
   * @param message - What to send. Text over 2,000 characters continues in more messages.
   * @returns Where the message is, so that `edit()` can change it later.
   */
  send: (channelId: string, message: HttpReply) => Promise<SentMessage>;
  /**
   * Edits a message that the bot sent, such as one from `send()`. Needs the bot `token` in
   * `createHandler()`. Discord doesn't allow this for private replies.
   *
   * @param message - The channel's and the message's ID.
   * @param reply - What to change. The rest stays as it is.
   * @returns `false` if the message is gone.
   */
  edit: (message: MessageTarget, reply: HttpReply) => Promise<boolean>;
}

/** Something to do later. Create one with {@link task}. */
export interface HttpTask<Schema extends StandardSchemaV1 | undefined = undefined> {
  /** A unique ID, saved with every scheduled task. If you rename it, the ones waiting won't run. */
  readonly id: string;
  /**
   * Validates the data that `schedule()` saves for `run`. Works with Zod, Valibot, ArkType and any
   * other Standard Schema library.
   */
  readonly state?: Schema;
  /**
   * How long to wait before each new try if `run` throws or the bot crashes during it, such as
   * `["10s", "1m", "10m"]`. After the last one, it gives up.
   *
   * @defaultValue Doesn't try again.
   */
  readonly retry?: readonly Duration[];
  /** Does the work. If it throws, the error is logged, and `retry` says what happens next. */
  run(context: TaskContext<Schema>): void | Promise<unknown>;
}

/** Any task, whatever its state is. */
export type AnyHttpTask = HttpTask<any>;

/**
 * Defines something to do later. Register it in `tasks`, then use a handler's `schedule()`.
 *
 * @param config - The task's ID, the state it needs, and what it does.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const expire = task({
 *   id: "expire-trial",
 *   state: z.object({ server: z.string() }),
 *   run: ({ env, state }) => env.TRIALS.delete(state.server),
 * });
 *
 * // In a handler:
 * await schedule(expire, { in: "7d", state: { server: interaction.guild_id } });
 * ```
 */
export function task<Schema extends StandardSchemaV1 | undefined = undefined>(
  config: HttpTask<Schema>,
): HttpTask<Schema> {
  return config;
}
