import type { Client, Interaction, RepliableInteraction } from "discord.js";
import { hasProperty } from "./internal/values.js";
import type { StateStore } from "./store.js";
import type { Logger } from "./logger.js";

export declare const viewHandle: unique symbol;

/** A mounted view. */
export interface ViewInstance {
  readonly id: string;
}

/**
 * A view that can be restored after a restart. Register it in a module's `views` so Harmonia can
 * find its saved instances.
 *
 * @typeParam Handle - What `mount()` and `app.views.get()` return for this view.
 */
export interface ViewDefinition<Handle extends ViewInstance = ViewInstance> {
  readonly id: string;
  readonly integration: Integration;
  readonly [viewHandle]?: Handle;
}

export interface ViewMountOptions {
  /** Let anyone use the view's controls, not only the user who opened it. */
  shared?: boolean;
}

const responseMarker = Symbol("harmonia.view");

/**
 * A view to mount, returned from a handler or passed to `mount()`. Integrations create these.
 *
 * @typeParam Handle - What mounting this view returns.
 */
export interface ViewResponse<Handle extends ViewInstance = ViewInstance> {
  readonly [responseMarker]: true;
  readonly integration: Integration;
  readonly options: ViewMountOptions;
  readonly [viewHandle]?: Handle;
}

/** The handle that mounting a view, or restoring a definition's instance, returns. */
export type ViewHandle<View extends ViewResponse | ViewDefinition> = NonNullable<
  View[typeof viewHandle]
>;

/**
 * Creates a view response for an integration.
 *
 * @param integration - The integration that mounts the view.
 * @param options - Who may use the view.
 * @param data - Whatever the integration needs to mount it.
 */
export function createViewResponse<Data extends object, Handle extends ViewInstance>(
  integration: Integration,
  options: ViewMountOptions,
  data: Data,
): ViewResponse<Handle> & Data {
  return { ...data, [responseMarker]: true, integration, options };
}

export function isViewResponse<Value>(value: Value): value is Value & ViewResponse {
  return hasProperty(value, responseMarker, (marker): marker is true => marker === true);
}

export interface BoundMount {
  <View extends ViewResponse>(view: View): Promise<ViewHandle<View>>;
}

export interface ViewMountContext {
  interaction: RepliableInteraction;
  ephemeral?: boolean;
  update?: boolean;
}

export interface IntegrationRuntime {
  dispatch(interaction: Interaction): Promise<boolean>;
  mount(view: ViewResponse, context: ViewMountContext): Promise<ViewInstance>;
  get(definition: ViewDefinition, id: string): Promise<ViewInstance | undefined>;
  detach(): Promise<void>;
}

export interface IntegrationContext {
  client: Client;
  state: StateStore;
  /** The registered definitions that belong to this integration. */
  views: readonly ViewDefinition[];
  log: Logger;
}

/** Renders views for a UI framework. Harmonia starts it the first time one of its views is used. */
export interface Integration {
  readonly name: string;
  create(context: IntegrationContext): IntegrationRuntime;
}
