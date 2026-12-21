import type { StandardSchemaV1, ViewDefinition, ViewMountOptions, ViewResponse } from "harmonia.js";
import type { Element, Store, StoreSetter } from "solid-js";
import type { Duration } from "./lifecycle.js";

export interface LiveRequest extends ViewOptions {
  render: () => Element;
}

export interface DurableRequest<State extends object> {
  definition: DurableView<State>;
  initial: State;
}

export type Request = { live: LiveRequest } | DurableRequest<object>;

/** Options for a live message. */
export interface ViewOptions extends ViewMountOptions {
  /** Time since the last accepted action, such as `"10m"`. */
  idle?: Duration;
  /** Static message to show on idle expiry. Otherwise the controls are disabled. */
  onIdle?: () => Element;
}

/** A mounted live message. */
export interface ViewHandle {
  readonly id: string;
  /** Disables the controls or replaces the message, then releases the Solid root. */
  end(replacement?: () => Element): Promise<void>;
}

/** A mounted message whose state survives restarts. */
export interface DurableHandle<State extends object> extends ViewHandle {
  readonly state: Store<State>;
  /** Queues a draft update and waits for persistence and delivery. */
  setState(update: (draft: State) => void): Promise<void>;
}

/** Settings shared by every instance of a durable view. */
export interface DurableOptions<State extends object> extends Omit<ViewOptions, "shared"> {
  /** Stable across restarts. */
  readonly id: string;
  /** Increment when the stored state or the meaning of controls changes. @defaultValue 1 */
  version?: number;
  /** Validates the JSON object on mount, restore and update. */
  state: StandardSchemaV1<State, State>;
  /** Renders the message with a reactive store and its draft setter. */
  render(state: Store<State>, setState: StoreSetter<State>): Element;
}

/** A registered definition. Call it with initial state to create a new message. */
export interface DurableView<State extends object>
  extends ViewDefinition<DurableHandle<State>>, DurableOptions<State> {
  (initial: State, options?: ViewMountOptions): ViewResponse<DurableHandle<State>>;
}
