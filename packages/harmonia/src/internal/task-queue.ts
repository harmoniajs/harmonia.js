import type { LoggerFactory } from "../logger.js";
import type { AtomicStateStore, StateStore } from "../store.js";
import { toError } from "./values.js";

interface Options {
  readonly store: StateStore;
  readonly logger: LoggerFactory;
  /** The bot that the tasks belong to, because several can share a store. */
  readonly owner: string;
  /** Runs a task. Returns whether it's done. */
  run(id: string): Promise<boolean>;
  /** Keeps track of a task that's running. */
  track(task: Promise<void>): void;
}

/** When each task runs, by its ID, in Unix milliseconds. */
type Waiting = Record<string, number>;

export type TaskQueue = ReturnType<typeof createTaskQueue>;

/** Tasks from two processes would overwrite each other without `compareAndSet()`. */
export function atomic(store: StateStore): AtomicStateStore {
  if (store.compareAndSet) return store as AtomicStateStore;
  throw new Error("Tasks need a store with `compareAndSet()`");
}

/** How often to look for tasks, in milliseconds. */
const interval = 60_000;

/** Runs saved tasks when it's time, and first the ones that the bot missed while it was off. */
export function createTaskQueue({ store: given, logger, owner, run, track }: Options) {
  const store = atomic(given);
  const key = `harmonia:tasks:${owner}`;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let next: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function report(error: unknown) {
    logger("harmonia").error({ error: toError(error) }, "failed to check scheduled tasks");
  }

  /**
   * Starts the timers of the next tasks, and looks again later. That also finds what another process
   * saved, and a timer can't wait longer than 24 days.
   */
  async function check() {
    try {
      const waiting = parse(await store.get(key));
      for (const [id, time] of Object.entries(waiting)) wait(id, time);
    } catch (error) {
      report(error);
    }
    if (!stopped) next = after(interval, () => void check());
  }

  function wait(id: string, time: number) {
    const delay = time - Date.now();
    // Twice as long, because the next check might be late.
    if (stopped || timers.has(id) || delay > 2 * interval) return;
    timers.set(
      id,
      after(delay, () => track(start(id))),
    );
  }

  async function start(id: string) {
    try {
      // If it can't run, it stays in `timers`. Otherwise the next check would start it again.
      if (!(await run(id))) return;
      await remove(id);
    } catch (error) {
      timers.delete(id);
      report(error);
    }
  }

  async function change(edit: (waiting: Waiting) => void) {
    while (true) {
      const before = await store.get(key);
      const waiting = parse(before);
      edit(waiting);
      const after = Object.keys(waiting).length ? JSON.stringify(waiting) : null;
      // If another process was faster, the next round finds its change.
      if (after === before || (await store.compareAndSet(key, before, after, null))) return;
    }
  }

  async function remove(id: string) {
    await change((waiting) => delete waiting[id]);
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  return {
    check,
    async add(id: string, time: number) {
      await change((waiting) => (waiting[id] = time));
      wait(id, time);
    },
    remove,
    /** Runs everything that's waiting now, for tests. */
    async runAll() {
      const waiting = Object.entries(parse(await store.get(key)));
      for (const [id] of waiting.sort(([, a], [, b]) => a - b)) await start(id);
    },
    /** Stops the timers. Tasks can still be saved, for when the bot is back. */
    stop() {
      stopped = true;
      clearTimeout(next);
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}

const parse = (saved: string | null): Waiting => JSON.parse(saved ?? "{}");

/** Starts a timer that doesn't keep the process running. */
function after(delay: number, run: () => void) {
  const timer = setTimeout(run, Math.max(delay, 0));
  timer.unref?.();
  return timer;
}
