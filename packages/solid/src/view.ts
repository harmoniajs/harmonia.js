import type {
  StandardSchemaV1,
  ViewDefinition,
  ViewMountOptions,
  ViewResponse,
} from "harmonia.js/integrations";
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

/** Options for `view()`. */
export interface ViewOptions extends ViewMountOptions {
  /** Ends the view after this long without a click, such as `"10m"`. */
  idle?: Duration;
  /** Replaces the message when the view goes idle. By default, only its controls are disabled. */
  onIdle?: () => Element;
}

/** A view that was sent. */
export interface ViewHandle {
  /** Identifies the view. Save it to find a durable view later. */
  readonly id: string;
  /**
   * Ends the view and disables its controls.
   *
   * @param replacement - Renders a message to show instead.
   */
  end(replacement?: () => Element): Promise<void>;
}

/**
 * A durable view that was sent.
 *
 * @typeParam State - The saved state.
 */
export interface DurableHandle<State extends object> extends ViewHandle {
  /** The current state. */
  readonly state: Store<State>;
  /**
   * Changes the state, saves it and updates the message.
   *
   * @param update - Edits a draft of the state.
   * @returns A promise that resolves once the message is updated.
   */
  setState(update: (draft: State) => void): Promise<void>;
}

/**
 * Options for `durable()`.
 *
 * @typeParam State - The saved state.
 */
export interface DurableOptions<State extends object> extends Omit<ViewOptions, "shared"> {
  /** A unique ID, saved with every view. Renaming it breaks messages already sent. */
  readonly id: string;
  /**
   * Increase this when saved state or controls stop being compatible. Messages from older versions
   * stop working.
   *
   * @defaultValue 1
   */
  version?: number;
  /**
   * How long the view works after it's sent, such as `"7d"`, or `null` to never expire.
   *
   * @defaultValue "24h"
   */
  lifetime?: Duration | null;
  /**
   * Validates the state. Works with Zod, Valibot, ArkType and any other Standard Schema library.
   * The schema has to return the same JSON object it was given, without defaults or transforms.
   */
  state: StandardSchemaV1<State, State>;
  /**
   * Renders the message from the saved state.
   *
   * @param state - The state, as a Solid store.
   * @param setState - Edits a draft of the state.
   * @returns The message.
   */
  render(state: Store<State>, setState: StoreSetter<State>): Element;
}

/**
 * A durable view's definition. Create one with `durable()`.
 *
 * @typeParam State - The saved state.
 */
export interface DurableView<State extends object>
  extends ViewDefinition<DurableHandle<State>>, DurableOptions<State> {
  /**
   * @param initial - The first state.
   * @param options - Who can use the view.
   * @returns The view, for a handler to return or pass to `mount()`.
   */
  (initial: State, options?: ViewMountOptions): ViewResponse<DurableHandle<State>>;
}
