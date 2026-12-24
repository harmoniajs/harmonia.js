import { milliseconds } from "../duration.js";
import { createLog, type LoggerFactory } from "../logger.js";
import { jsonRoundTrip, type JsonValue, type StandardSchemaV1 } from "../schema.js";
import type { StateStore } from "../store.js";
import type { TaskTime } from "../task-settings.js";
import { parseState } from "./component-state.js";
import { toError } from "./values.js";

interface Definition {
  readonly id: string;
  readonly state?: StandardSchemaV1;
  run(context: any): void | Promise<unknown>;
}

/** The app's tasks, and what it runs them with. */
export interface TaskApp {
  readonly tasks: ReadonlyMap<string, RegisteredTask>;
  readonly store: StateStore;
  readonly logger: LoggerFactory;
  /** What `run` receives besides `state` and `log`. */
  readonly context: object;
}

export interface RegisteredTask {
  readonly definition: Definition;
  readonly module?: { readonly name?: string };
}

interface SavedTask {
  readonly definitionId: string;
  /** When it's due, in Unix milliseconds. */
  readonly time: number;
  readonly state?: JsonValue;
}

/** How long to keep a task that the app can't run, in milliseconds. */
const patience = 7 * 24 * 60 * 60_000;

/** Where a task is saved. Over HTTP, this is also its ID for the app's `schedule` and `wake()`. */
export const taskKey = (id: string) => `harmonia:task:${id}`;

/** Finds a task's ID in its key. */
export const taskId = (key: string) => /^harmonia:task:(.+)$/.exec(key)?.[1];

/** Saves a task. Returns its ID, and when to run it in Unix milliseconds. */
export async function saveTask(
  store: StateStore,
  definition: Definition,
  options: TaskTime & { readonly state?: unknown },
) {
  const time = options.at ? options.at.getTime() : Date.now() + milliseconds(options.in);
  if (Number.isNaN(time)) throw new RangeError("`at` isn't a valid date");
  const state = options.state === undefined ? undefined : jsonRoundTrip(options.state);
  await parseState(`Task ${definition.id}`, definition.state, state);
  const id = crypto.randomUUID();
  const task: SavedTask = { definitionId: definition.id, time, state };
  await store.set(taskKey(id), JSON.stringify(task), null);
  return { id, time };
}

/** Deletes a task. Returns whether it was still waiting. */
export async function deleteTask(store: StateStore, id: string) {
  return (await store.take(taskKey(id))) !== null;
}

/**
 * Runs a task, unless someone cancelled it or another process was faster.
 *
 * @returns Whether it's done. A task that the app can't run stays saved for a week.
 */
export async function runTask(id: string, { tasks, store, logger, context }: TaskApp) {
  const saved = await store.get(taskKey(id));
  if (!saved) return true;
  const { definitionId, time, state } = JSON.parse(saved) as SavedTask;
  const { definition, module } = tasks.get(definitionId) ?? {};
  const log = createLog(logger(module?.name ?? definitionId), {
    handler: definitionId,
    taskId: id,
  });

  let run: () => void | Promise<unknown>;
  try {
    if (!definition) throw new Error(`Register ${definitionId} in \`tasks\` to run it`);
    const parsed = await parseState(`Task ${definitionId}`, definition.state, state);
    run = () => definition.run({ ...context, state: parsed, log });
  } catch (error) {
    log.error({ error: toError(error) }, "saved task doesn't fit");
    // Until then, it runs after all if someone undoes the change.
    if (Date.now() < time + patience) return false;
    await deleteTask(store, id);
    return true;
  }

  if (!(await deleteTask(store, id))) return true;
  log.debug("running task");
  try {
    await run();
  } catch (error) {
    log.error({ error: toError(error) }, "task failed");
  }
  return true;
}
