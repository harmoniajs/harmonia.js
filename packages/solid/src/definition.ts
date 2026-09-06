import type { SetStoreFunction, Store } from "solid-js/store";
import {
  createViewResponse,
  type StandardSchemaV1,
  type ViewResponse,
  type ViewMountOptions,
  type ViewDefinition as CoreViewDefinition,
} from "harmonia.js";
import type { Element } from "./renderer.js";
import { milliseconds, type Duration } from "./lifecycle.js";

export interface ViewContext<State extends object> {
  state: Store<State>;
  setState: SetStoreFunction<State>;
  /** Finish after the action returns, replacing the message and revoking its controls. */
  end(replacement: () => Element): void;
  dispose(): void;
}
export interface ViewOptions<State extends object> {
  readonly id: string;
  version?: number;
  readonly state: StandardSchemaV1<State, State>;
  render(context: ViewContext<State>): Element;
  idle?: Duration;
  durable?: boolean;
  onIdle?: (handle: ViewHandle<State>) => void | Promise<void>;
}
export interface ViewDefinition<State extends object>
  extends ViewOptions<State>, CoreViewDefinition<State, ViewHandle<State>> {
  (state: State, options?: ViewMountOptions): ViewResponse;
}
export interface ViewHandle<State extends object> {
  readonly id: string;
  readonly state: Store<State>;
  setState(
    update:
      | Partial<State>
      | ((setState: SetStoreFunction<State>, state: Store<State>) => void | Promise<void>),
  ): Promise<void>;
  flush(): Promise<void>;
  end(replacement: () => Element): Promise<void>;
  dispose(): Promise<void>;
}
export function view<State extends object>(definition: ViewOptions<State>): ViewDefinition<State> {
  validateDefinition(definition);
  const callable = (state: State, options?: ViewMountOptions) =>
    createViewResponse(result, state, options);
  const result: ViewDefinition<State> = Object.assign(callable, definition, {
    integration: "solid",
  });
  return result;
}
export function validateDefinition<State extends object>(definition: ViewOptions<State>): void {
  if (!/^[\w:-]{1,100}$/.test(definition.id))
    throw new Error("View definitions require a stable id");
  if (
    definition.version !== undefined &&
    (!Number.isSafeInteger(definition.version) || definition.version < 1)
  )
    throw new Error("View versions must be positive integers");
  if (definition.onIdle && definition.idle === undefined) throw new Error("onIdle requires idle");
  if (definition.idle !== undefined) milliseconds(definition.idle);
}
