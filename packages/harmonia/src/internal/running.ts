import type { LoggerFactory } from "../logger.js";

/** How long a shutdown can wait, in milliseconds. Docker kills a container after 10 seconds. */
const patience = 8000;

/** Keeps track of the handlers that are running, so that a shutdown can let them finish. */
export function createRunning(logger: LoggerFactory) {
  const tasks = new Set<Promise<unknown>>();

  return {
    add(task: Promise<unknown>) {
      tasks.add(task);
      void task.finally(() => tasks.delete(task));
    },
    /**
     * Waits for the handlers. One of them might be waiting for the shutdown, so this can't take
     * forever.
     *
     * @returns A function that waits for something else in the time that's left.
     */
    async finish() {
      const { promise: deadline, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, patience).unref?.();
      async function wait(task: Promise<unknown>) {
        await Promise.race([task, deadline]);
      }
      await wait(Promise.allSettled(tasks));
      if (tasks.size)
        logger("harmonia").warn({ running: tasks.size }, "shut down before every handler finished");
      return wait;
    },
  };
}
