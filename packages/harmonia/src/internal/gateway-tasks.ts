import { Events, type Client } from "discord.js";
import type { Api } from "../api.js";
import type { LoggerFactory } from "../logger.js";
import type { StateStore } from "../store.js";
import type { TaskContext, TaskRuntime } from "../tasks.js";
import { editMessage, sendMessage } from "./gateway-messages.js";
import { wasThere } from "./rejection.js";
import type { createRunning } from "./running.js";
import { deleteTask, runTask, saveTask, type RegisteredTask } from "./saved-tasks.js";
import { atomic, createTaskQueue, type TaskQueue } from "./task-queue.js";

/** Runs tasks while the client is logged in. */
export function createGatewayTasks(
  tasks: ReadonlyMap<string, RegisteredTask>,
  store: StateStore,
  logger: LoggerFactory,
) {
  if (tasks.size) atomic(store);
  let queue: TaskQueue | undefined;
  let stop = () => {};

  /** Until then, the bot doesn't know which application it is. */
  function loggedIn() {
    if (!queue) throw new Error("Log in before you schedule or cancel a task");
    return queue;
  }

  const runtime: TaskRuntime = {
    async schedule(definition, options) {
      const queue = loggedIn();
      const { id, time } = await saveTask(store, definition, options);
      await queue.add(id, time);
      return id;
    },
    async cancel(id) {
      const queue = loggedIn();
      if (!(await deleteTask(store, id))) return false;
      await queue.remove(id);
      return true;
    },
  };

  return {
    ...runtime,
    attach(client: Client, api: Api, { add: track }: ReturnType<typeof createRunning>) {
      if (!tasks.size) return;
      const messages: Pick<TaskContext<any>, "send" | "edit"> = {
        send: (channelId, message) => sendMessage(client, channelId, message),
        edit: (message, reply) => wasThere(editMessage(client, message, reply)),
      };
      const app = { tasks, store: atomic(store), logger, context: { client, api, ...messages } };
      const start = ({ application }: Client<true>) => {
        const run = (id: string, due: number) => runTask(id, app, due);
        queue = createTaskQueue({ store, logger, owner: application.id, run, track });
        void queue.check();
      };
      if (client.isReady()) start(client);
      else client.once(Events.ClientReady, start);
      stop = () => {
        client.off(Events.ClientReady, start);
        queue?.stop();
      };
    },
    detach: () => stop(),
    /** Runs everything that's waiting now, for tests. */
    runAll: async () => queue?.runAll(),
  };
}
