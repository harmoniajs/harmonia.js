import type { Client, Interaction } from "discord.js";

import type { BotContext } from "./bot.js";
import type { AnyCommandDefinition } from "./commands.js";
import type { AnyComponentDefinition } from "./components.js";
import type { EventDefinition } from "./events.js";
import type { AnyGuard } from "./guards.js";
import type { ViewDefinition } from "./integrations.js";
import type { Log } from "./logger.js";
import type { ComponentResponse } from "./responses.js";
import type { AnyTaskDefinition } from "./tasks.js";

/** What a module's `setup` receives. */
export interface ModuleSetupContext extends BotContext {
  /** The Discord.js client passed to `app.attach()`. */
  client: Client;
  /** Logs under the module's name. */
  log: Log;
}

/** Undoes a module's `setup` when the app detaches. */
export type ModuleCleanup = () => void | Promise<void>;

/** What a module's or app's `onError` receives. */
export interface InteractionErrorContext extends BotContext {
  /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
  error: Error;
  /** The Discord.js interaction. */
  interaction: Interaction;
  /** Logs like the handler's own `log`. */
  log: Log;
  /** The module that has the command or component. Missing if its saved data couldn't be loaded. */
  module?: HarmoniaModule;
}

/** Returns the reply for an error. If it returns nothing, the next handler runs. */
export type InteractionErrorHandler = (
  context: InteractionErrorContext,
) => ComponentResponse | Promise<ComponentResponse>;

/** Commands, components and events that belong together. */
export interface HarmoniaModule {
  /** The name in log messages. It doesn't change command names or component IDs. */
  readonly name?: string;
  /** Commands to register. */
  readonly commands?: readonly AnyCommandDefinition[];
  /** Buttons, select menus and modals to register. */
  readonly components?: readonly AnyComponentDefinition[];
  /** Durable views to register. */
  readonly views?: readonly ViewDefinition[];
  /** Tasks to register, so that they can be scheduled. */
  readonly tasks?: readonly AnyTaskDefinition[];
  /** Discord.js events to handle. */
  readonly events?: readonly EventDefinition[];
  /** Checks that run before every command and component in the module, and before their guards. */
  readonly guards?: readonly AnyGuard[];
  /** Runs when the app attaches to a client. Return a function to clean up when it detaches. */
  readonly setup?: (
    context: ModuleSetupContext,
  ) => void | ModuleCleanup | Promise<void | ModuleCleanup>;
  /** Handles errors that a command's or component's own `onError` doesn't. */
  readonly onError?: InteractionErrorHandler;
}

/**
 * Groups commands, components and events.
 *
 * @param module - The definitions, plus guards and an error handler that apply to all of them.
 * @returns The module, for the app's `modules`.
 *
 * @example
 * ```ts
 * export default defineModule({
 *   name: "greetings",
 *   commands: [greet],
 *   components: [waveButton],
 * });
 * ```
 */
export function defineModule<const Module extends HarmoniaModule>(module: Module): Module {
  return module;
}
