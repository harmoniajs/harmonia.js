import type { ComponentState } from "./component-settings.js";
import type { Duration } from "./duration.js";
import type { BotContext } from "./http-bot.js";
import type { HttpEnv } from "./http-handlers.js";
import { tasksFor } from "./internal/current-tasks.js";
import type { Log } from "./logger.js";
import type { StandardSchemaV1 } from "./schema.js";
import type { TaskOptions } from "./task-settings.js";

/** What a task's `run` receives. */
export interface TaskContext<Schema extends StandardSchemaV1 | undefined> extends BotContext {
  /** The `env` passed to `wake()`, or to `attach()` if the handler is `resident`. */
  env: HttpEnv;
  /** The data saved by `schedule()`, or `undefined` if there's no schema. */
  state: ComponentState<Schema>;
  /** Logs under the module's name, with the task's name and ID. */
  log: Log;
}

/** Options for {@link task}. */
export interface HttpTaskConfig<Schema extends StandardSchemaV1 | undefined> {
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

/** Something to do later. Create one with {@link task}. */
export interface HttpTask<
  Schema extends StandardSchemaV1 | undefined = undefined,
> extends HttpTaskConfig<Schema> {
  /**
   * Runs the task later, even if the bot restarts before that. Use it in a handler or another task.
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
export type AnyHttpTask = HttpTask<any>;

/**
 * Defines something to do later. Register it in `tasks`, then use `schedule()`.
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
 * await expire.schedule({ in: "7d", state: { server: interaction.guild_id } });
 * ```
 */
export function task<Schema extends StandardSchemaV1 | undefined = undefined>(
  config: HttpTaskConfig<Schema>,
): HttpTask<Schema> {
  const definition: HttpTask<Schema> = {
    ...config,
    schedule: async (options) => tasksFor(definition).schedule(definition, options),
    cancel: async (id) => tasksFor(definition).cancel(id),
  };
  return definition;
}
