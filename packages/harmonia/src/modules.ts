import type { Client, Interaction } from "discord.js";

import type { AnyCommandDefinition } from "./commands.js";
import type { AnyComponentDefinition, ComponentResponse } from "./components.js";
import type { AnyGuard } from "./guards.js";
import type { AnyViewDefinition } from "./integrations.js";

export interface ModuleSetupContext {
  client: Client;
}

export type ModuleCleanup = () => void | Promise<void>;

export interface InteractionErrorContext {
  /** The thrown value, or an `Error` with it as `cause` if it isn't one. */
  error: Error;
  interaction: Interaction;
  module?: HarmoniaModule;
}

export type InteractionErrorHandler = (
  context: InteractionErrorContext,
) => ComponentResponse | Promise<ComponentResponse>;

export interface HarmoniaModule {
  readonly name?: string;
  readonly commands?: readonly AnyCommandDefinition[];
  readonly components?: readonly AnyComponentDefinition[];
  readonly views?: readonly AnyViewDefinition[];
  readonly guards?: readonly AnyGuard[];
  readonly setup?: (
    context: ModuleSetupContext,
  ) => void | ModuleCleanup | Promise<void | ModuleCleanup>;
  readonly onError?: InteractionErrorHandler;
}

export function defineModule<const Module extends HarmoniaModule>(module: Module): Module {
  return module;
}
