import type { Client, Interaction, RepliableInteraction } from "discord.js";
import { hasProperty } from "./internal/values.js";
import type { StandardSchemaV1 } from "./schema.js";
import type { StateStore } from "./store.js";
import type { Logger } from "./logger.js";

export declare const viewHandle: unique symbol;
export interface ViewInstance {
  readonly id: string;
}
export interface ViewDefinition<State extends object, Handle extends ViewInstance> {
  readonly id: string;
  readonly integration: string;
  readonly state: StandardSchemaV1<State, State>;
  readonly [viewHandle]?: Handle;
}
export type AnyViewDefinition = ViewDefinition<any, ViewInstance>;
export type InitialViewState<Definition extends AnyViewDefinition> = StandardSchemaV1.InferInput<
  Definition["state"]
>;
export type ViewHandle<Definition extends AnyViewDefinition> = NonNullable<
  Definition[typeof viewHandle]
>;
export interface ViewMountOptions {
  shared?: boolean;
}
export interface BoundMount {
  <Definition extends AnyViewDefinition>(
    definition: Definition,
    state: InitialViewState<Definition>,
    options?: ViewMountOptions,
  ): Promise<ViewHandle<Definition>>;
}

const responseMarker = Symbol("harmonia.view.response");
export interface ViewResponse {
  readonly [responseMarker]: true;
  readonly definition: AnyViewDefinition;
  readonly state: object;
  readonly options: ViewMountOptions;
}
export function createViewResponse<Definition extends AnyViewDefinition>(
  definition: Definition,
  state: InitialViewState<Definition>,
  options: ViewMountOptions = {},
): ViewResponse {
  return { [responseMarker]: true, definition, state, options };
}
export function isViewResponse<Value>(value: Value): value is Value & ViewResponse {
  return hasProperty(value, responseMarker, (marker): marker is true => marker === true);
}

export interface ViewMountContext {
  interaction: RepliableInteraction;
  ephemeral?: boolean;
  update?: boolean;
}
export interface IntegrationRuntime {
  dispatch(interaction: Interaction): Promise<boolean>;
  mount(
    definition: AnyViewDefinition,
    state: InitialViewState<AnyViewDefinition>,
    options: ViewMountOptions,
    context: ViewMountContext,
  ): Promise<ViewInstance>;
  get(definition: AnyViewDefinition, id: string): Promise<ViewInstance | undefined>;
  detach(): Promise<void>;
}
export interface IntegrationContext {
  client: Client;
  state: StateStore;
  views: readonly AnyViewDefinition[];
  log: Logger;
}
export interface Integration {
  readonly name: string;
  create(context: IntegrationContext): IntegrationRuntime;
}
