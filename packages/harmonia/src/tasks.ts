import type { Client, MessageCreateOptions } from "discord.js";
import type { ApiContext } from "./api.js";
import type { ComponentState } from "./component-settings.js";
import type { Duration } from "./duration.js";
import type { Log } from "./logger.js";
import type { ResponseValue } from "./responses.js";
import type { StandardSchemaV1 } from "./schema.js";
import type { MessageTarget, SentMessage } from "./sent-message.js";
import type { TaskOptions } from "./task-settings.js";

/** What a task's `run` receives. */
export interface TaskContext<Schema extends StandardSchemaV1 | undefined> extends ApiContext {
  /** The Discord.js client. */
  client: Client<true>;
  /** The data saved by `schedule()`, or `undefined` if there's no schema. */
  state: ComponentState<Schema>;
  /** Logs under the module's name, with the task's name and ID. */
  log: Log;
  /**
   * Sends a message to a channel or thread. It works from every shard, unlike a channel from
   * `client`. Nobody gets pinged unless you set `allowedMentions`.
   *
   * @param channelId - The channel's ID.
   * @param message - What to send. Text over 2,000 characters continues in more messages.
   * @returns Where the message is, so that `edit()` can change it later.
   */
  send: (channelId: string, message: string | MessageCreateOptions) => Promise<SentMessage>;
  /**
   * Edits a message that the bot sent, such as one from `send()`. Discord doesn't allow this for
   * private replies.
   *
   * @param message - The channel's and the message's ID.
   * @param reply - What to change. The rest stays as it is.
   * @returns `false` if the message is gone.
   */
  edit: (message: MessageTarget, reply: ResponseValue) => Promise<boolean>;
}

/** Options for {@link task}. */
export interface TaskConfig<Schema extends StandardSchemaV1 | undefined> {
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

/** Saves tasks and runs them. A `Harmonia` app is one. */
export interface TaskRuntime {
  schedule<Schema extends StandardSchemaV1 | undefined>(
    definition: TaskConfig<Schema>,
    options: TaskOptions<Schema>,
  ): Promise<string>;
  cancel(id: string): Promise<boolean>;
}

/** Something to do later. Create one with {@link task}. */
export interface TaskDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
> extends TaskConfig<Schema> {
  runtime?: TaskRuntime;
  /**
   * Runs the task later, even if the bot restarts before that. The bot has to be logged in.
   *
   * @param options - When to run it, and its state if it has a schema.
   * @returns The scheduled task's ID, for `cancel()`.
   */
  schedule(options: TaskOptions<Schema>): Promise<string>;
  /**
   * Cancels a scheduled task, or what's left of its retries. If it's running, it can still finish.
   *
   * @param id - What `schedule()` returned.
   * @returns `false` if it's running, done or already cancelled.
   */
  cancel(id: string): Promise<boolean>;
}

/** Any task, whatever its state is. */
export type AnyTaskDefinition = TaskDefinition<any>;

/**
 * Defines something to do later. Register it in a module's `tasks`, then use `schedule()`.
 *
 * @param config - The task's ID, the state it needs, and what it does.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const remind = task({
 *   id: "remind",
 *   state: z.object({ user: z.string(), text: z.string() }),
 *   run: ({ client, state }) => client.users.send(state.user, state.text),
 * });
 *
 * // In a handler:
 * await remind.schedule({ in: "2h", state: { user: user.id, text: "Stretch!" } });
 * ```
 */
export function task<Schema extends StandardSchemaV1 | undefined = undefined>(
  config: TaskConfig<Schema>,
): TaskDefinition<Schema> {
  const definition: TaskDefinition<Schema> = {
    ...config,
    schedule: async (options) => runtimeOf(definition).schedule(definition, options),
    cancel: async (id) => runtimeOf(definition).cancel(id),
  };
  return definition;
}

function runtimeOf({ id, runtime }: AnyTaskDefinition) {
  if (!runtime) throw new Error(`Register ${id} in a module's \`tasks\` before using it`);
  return runtime;
}

export function bindTask(definition: AnyTaskDefinition, runtime: TaskRuntime): void {
  if (definition.runtime && definition.runtime !== runtime)
    throw new Error(`Task ${definition.id} is already bound to another Harmonia instance`);
  definition.runtime = runtime;
}
