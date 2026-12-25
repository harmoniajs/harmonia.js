import { milliseconds, type Duration } from "../duration.js";
import { createLog, type LoggerFactory } from "../logger.js";
import { jsonRoundTrip, type JsonValue, type StandardSchemaV1 } from "../schema.js";
import type { AtomicStateStore, StateStore } from "../store.js";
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
  readonly store: AtomicStateStore;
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
  /** Whether a process is working on it. If it's still here when it's due, that process died. */
  readonly running?: true;
  readonly state?: JsonValue;
}

const hour = 60 * 60_000;

/** How long to keep a task that the app can't run, in milliseconds. */
const patience = 7 * 24 * hour;

/** How long a running task can go without a sign of life, in milliseconds. */
const silence = 60_000;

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
  const task: SavedTask = { definitionId: definition.id, time, failures: 0, state };
  await store.set(taskKey(id), JSON.stringify(task), null);
  return { id, time };
}

const parse = (saved: string): SavedTask => JSON.parse(saved);

/** Deletes a task, and with it any new tries. Returns whether it was still waiting. */
export async function deleteTask(store: StateStore, id: string) {
  const saved = await store.take(taskKey(id));
  return saved !== null && !parse(saved).running;
}

/**
 * Runs a task, unless someone cancelled it or another process was faster.
 *
 * @param due - When the caller expects it. Another process might have moved it since.
 * @returns When to try again in Unix milliseconds, or `undefined` if there's nothing left to do.
 */
export async function runTask(
  id: string,
  app: TaskApp,
  due = Infinity,
): Promise<number | undefined> {
  const { tasks, store, logger, context } = app;
  const saved = await store.get(taskKey(id));
  if (!saved) return undefined;
  const { running, ...task } = parse(saved);
  if (task.time > due || (running && task.time > Date.now())) return task.time;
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

  const wait = definition.retry?.[failures];
  const pause = wait && milliseconds(wait);
  const retryIn = (delay: number): SavedTask => ({
    ...task,
    time: Date.now() + delay,
    failures: failures + 1,
  });
  const backup = pause
    ? (): SavedTask => ({ ...retryIn(Math.max(pause, silence)), running: true })
    : undefined;
  const finish = await claim(store, id, saved, backup);
  // Someone else changed it, so it might be due later now.
  if (!finish) return runTask(id, app, task.time);

  if (running) log.warn("task was interrupted, trying again");
  log.debug("running task");
  let next: SavedTask | undefined;
  try {
    await definition.run({ ...context, state, log });
  } catch (error) {
    log.error({ error: toError(error) }, pause ? "task failed, trying again later" : "task failed");
    if (pause) next = retryIn(pause);
  }
  await finish(next);
  return next?.time;
}

/**
 * Claims a task if it's still what was read, so that only one process runs it.
 *
 * @param backup - Creates the try that's left if this process dies. Without it, the task is deleted
 * before it runs.
 * @returns A function that saves the next try, or deletes the task if there's none. If another
 * process was faster, `undefined`.
 */
async function claim(store: AtomicStateStore, id: string, saved: string, backup?: () => SavedTask) {
  let current: string | null = saved;

  async function replace(task?: SavedTask) {
    const next = task ? JSON.stringify(task) : null;
    const replaced = await store.compareAndSet(taskKey(id), current, next, null);
    if (replaced) current = next;
    return replaced;
  }

  if (!(await replace(backup?.()))) return undefined;
  if (!backup) return async () => {};

  let renewed: Promise<unknown> = Promise.resolve();
  const timer = setInterval(() => {
    // There's time for another one if this fails.
    renewed = renewed.then(() => replace(backup())).catch(() => {});
  }, silence / 3);
  timer.unref?.();
  return async (next?: SavedTask) => {
    clearInterval(timer);
    await renewed;
    await replace(next);
  };
}
