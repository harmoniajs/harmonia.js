import { AsyncLocalStorage } from "node:async_hooks";
import type { AnyHttpTask, HttpTask } from "../http-tasks.js";
import type { StandardSchemaV1 } from "../schema.js";
import type { TaskOptions } from "../task-settings.js";

/** Schedules and cancels tasks with the `env` of a request or another task. */
export interface TaskActions {
  schedule<Schema extends StandardSchemaV1 | undefined>(
    definition: HttpTask<Schema>,
    options: TaskOptions<Schema>,
  ): Promise<string>;
  cancel(id: string): Promise<boolean>;
}

/** What the running request or task can use. Over HTTP, a definition doesn't have an `env`. */
export const currentTasks = new AsyncLocalStorage<TaskActions>();

export function tasksFor({ id }: AnyHttpTask): TaskActions {
  const tasks = currentTasks.getStore();
  if (!tasks) throw new Error(`Schedule or cancel ${id} in a handler or another task`);
  return tasks;
}
