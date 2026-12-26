import type { Client, ClientEvents } from "discord.js";
import type { BotContext } from "../bot.js";
import type { EventType } from "../events.js";
import { createLog, type LoggerFactory } from "../logger.js";
import type { HarmoniaModule } from "../modules.js";
import type { createRunning } from "./running.js";

/**
 * Runs the modules' event handlers.
 *
 * @returns A function that stops listening.
 */
export function listen(
  client: Client,
  modules: readonly HarmoniaModule[],
  context: BotContext,
  logger: LoggerFactory,
  running: ReturnType<typeof createRunning>,
) {
  const stops = modules.flatMap(({ name, events = [] }) =>
    events.map((definition) => {
      const { type } = definition;
      const log = createLog(logger(name ?? type), { handler: type });

      async function run(...args: ClientEvents[EventType]) {
        try {
          await definition.run({ ...context, log }, ...args);
        } catch (error) {
          log.error({ error }, "event failed");
        }
      }
      const listener = (...args: ClientEvents[EventType]) => {
        const task = run(...args);
        running.add(task);
        // Discord.js ignores it, but `testBot()` waits for it.
        return task;
      };
      client.on(type, listener);
      return () => client.off(type, listener);
    }),
  );
  return () => {
    for (const stop of stops) stop();
  };
}
