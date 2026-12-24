import { milliseconds, type Duration } from "../duration.js";
import { createLog, type LoggerFactory } from "../logger.js";
import { jsonRoundTrip, type JsonValue, type StandardSchemaV1 } from "../schema.js";
import type { StateStore } from "../store.js";
import type { TaskTime } from "../task-settings.js";
import { parseState } from "./component-state.js";
import { toError } from "./values.js";

interface Definition {
  readonly id: string;
  readonly state?: StandardSchemaV1;
  readonly retry?: readonly Duration[];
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
  /** How often it failed so far. */
  readonly failures: number;
  readonly state?: JsonValue;
}

const hour = 60 * 60_000;

/** How long to keep a task that the app can't run, in milliseconds. */
const patience = 7 * 24 * hour;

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
  await write(store, id, { definitionId: definition.id, time, failures: 0, state });
  return { id, time };
}

function write(store: StateStore, id: string, task: SavedTask) {
  return store.set(taskKey(id), JSON.stringify(task), null);
}

/** Deletes a task. Returns whether it was still waiting. */
export async function deleteTask(store: StateStore, id: string) {
  return (await store.take(taskKey(id))) !== null;
}

/**
 * Runs a task, unless someone cancelled it or another process was faster.
 *
 * @param due - When the caller expects it. Another process might have moved it since.
 * @returns When to try again in Unix milliseconds, or `undefined` if there's nothing left to do.
 */
export async function runTask(
  id: string,
  { tasks, store, logger, context }: TaskApp,
  due = Infinity,
): Promise<number | undefined> {
  const saved = await store.get(taskKey(id));
  if (!saved) return undefined;
  const task = JSON.parse(saved) as SavedTask;
  if (task.time > due) return task.time;
  const { definitionId, failures } = task;
  const { definition, module } = tasks.get(definitionId) ?? {};
  const log = createLog(logger(module?.name ?? definitionId), {
    handler: definitionId,
    taskId: id,
  });

  let state: unknown;
  try {
    if (!definition) throw new Error(`Register ${definitionId} in \`tasks\` to run it`);
    state = await parseState(`Task ${definitionId}`, definition.state, task.state);
  } catch (error) {
    log.error({ error: toError(error) }, "saved task doesn't fit");
    // Until then, it runs after all if someone undoes the change.
    if (Date.now() < task.time + patience) return Date.now() + hour;
    await deleteTask(store, id);
    return undefined;
  }

  if (!(await claim(store, id, saved))) return undefined;
  log.debug("running task");
  try {
    await definition.run({ ...context, state, log });
    return undefined;
  } catch (error) {
    const wait = definition.retry?.[failures];
    log.error({ error: toError(error) }, wait ? "task failed, trying again later" : "task failed");
    if (!wait) return undefined;
    const time = Date.now() + milliseconds(wait);
    await write(store, id, { ...task, time, failures: failures + 1 });
    return time;
  }
}

/** Deletes a task if it's still what was read, so that only one process runs it. */
async function claim(store: StateStore, id: string, saved: string) {
  if (!store.compareAndSet) return deleteTask(store, id);
  return store.compareAndSet(taskKey(id), saved, null, null);
}
