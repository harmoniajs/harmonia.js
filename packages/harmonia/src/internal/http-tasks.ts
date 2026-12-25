import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { LoggerFactory } from "../logger.js";
import type { StateStore } from "../store.js";
import { currentTasks, type TaskActions } from "./current-tasks.js";
import { publicKeyFor, storeFor } from "./http-config.js";
import type { HttpViews } from "./http-views.js";
import type { createRunning } from "./running.js";
import { deleteTask, runTask, saveTask, taskKey, type RegisteredTask } from "./saved-tasks.js";
import { atomic, createTaskQueue, type TaskQueue } from "./task-queue.js";

export type HttpTasks = ReturnType<typeof createHttpTasks>;

interface TasksOptions {
  config: HttpConfig;
  tasks: ReadonlyMap<string, RegisteredTask>;
  views: HttpViews;
  logger: LoggerFactory;
}

/** Runs tasks when `wake()` is called, or by itself if the handler is resident. */
export function createHttpTasks({ config, tasks, views, logger }: TasksOptions) {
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

  /** Runs something that can schedule and cancel tasks. */
  function within<Result>(env: HttpEnv, store: () => StateStore, run: () => Result): Result {
    const actions: TaskActions = {
      async schedule(definition, options) {
        if (tasks.get(definition.id)?.definition !== definition)
          throw new Error(`Register ${definition.id} in \`tasks\` before using it`);
        const start = alarm(env);
        const { id, time } = await saveTask(atomic(store()), definition, options);
        await start(id, time);
        return id;
      },
      async cancel(id) {
        if (!(await deleteTask(store(), id))) return false;
        await queue?.remove(id);
        return true;
      },
    };
    return currentTasks.run(actions, run);
  }

  async function run(env: HttpEnv, id: string, due?: number) {
    const store = storeFor(config, env);
    const scope = views.open({ env, state: store, about: { taskId: id } });
    const { api, bot } = scope;
    const options = { tasks, store: atomic(store()), logger, context: { env, api, bot } };
    try {
      return await within(env, store, () => runTask(id, options, due));
    } finally {
      await scope.close();
    }
  }

  return {
    within,
    async wake(env: HttpEnv, id: string) {
      const again = await run(env, id);
      if (again) await config.schedule?.(taskKey(id), again, env);
    },
    async attach(env: HttpEnv, { add: track }: ReturnType<typeof createRunning>) {
      if (!config.resident || config.schedule || !tasks.size) return;
      queue = createTaskQueue({
        store: storeFor(config, env)(),
        logger,
        owner: publicKeyFor(config, env),
        run: (id, due) => run(env, id, due),
        track,
      });
      await queue.check();
    },
    detach: () => queue?.stop(),
  };
}
