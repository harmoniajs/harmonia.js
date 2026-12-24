import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { TaskActions } from "../http-tasks.js";
import type { LoggerFactory } from "../logger.js";
import { publicKeyFor, storeFor } from "./http-config.js";
import type { createRunning } from "./running.js";
import { deleteTask, runTask, saveTask, taskKey, type RegisteredTask } from "./saved-tasks.js";
import { createTaskQueue, type TaskQueue } from "./task-queue.js";

export type HttpTasks = ReturnType<typeof createHttpTasks>;

/** How long to wait before looking if the app can run a task again, in milliseconds. */
const interval = 60 * 60_000;

/** Runs tasks when `wake()` is called, or by itself if the handler is resident. */
export function createHttpTasks(
  config: HttpConfig,
  tasks: ReadonlyMap<string, RegisteredTask>,
  logger: LoggerFactory,
) {
  let queue: TaskQueue | undefined;

  /** Finds what calls back when a task is due. */
  function alarm(env: HttpEnv) {
    const { schedule, resident } = config;
    if (schedule) return (id: string, time: number) => schedule(taskKey(id), time, env);
    if (queue) return queue.add;
    throw new Error(
      resident
        ? "Call `attach()` on the handler before you schedule a task"
        : "Set `schedule` or `resident` in createHandler to use tasks",
    );
  }

  function actions(env: HttpEnv, store = storeFor(config, env)): TaskActions {
    return {
      async schedule(definition, options) {
        if (tasks.get(definition.id)?.definition !== definition)
          throw new Error(`Register ${definition.id} in \`tasks\` before using it`);
        const start = alarm(env);
        const { id, time } = await saveTask(store(), definition, options);
        await start(id, time);
        return id;
      },
      async cancel(id) {
        if (!(await deleteTask(store(), id))) return false;
        await queue?.remove(id);
        return true;
      },
    };
  }

  function run(env: HttpEnv, id: string) {
    const store = storeFor(config, env);
    const context = { env, ...actions(env, store) };
    return runTask(id, { tasks, store: store(), logger, context });
  }

  return {
    actions,
    async wake(env: HttpEnv, id: string) {
      if (await run(env, id)) return;
      // The alarm is used up, but the next deployment might fix it.
      await config.schedule?.(taskKey(id), Date.now() + interval, env);
    },
    async attach(env: HttpEnv, { add: track }: ReturnType<typeof createRunning>) {
      if (!config.resident || config.schedule || !tasks.size) return;
      queue = createTaskQueue({
        store: storeFor(config, env)(),
        logger,
        owner: publicKeyFor(config, env),
        run: (id) => run(env, id),
        track,
      });
      await queue.check();
    },
    detach: () => queue?.stop(),
  };
}
