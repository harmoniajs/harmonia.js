import type { InteractionReplyOptions, MessageComponentInteraction } from "discord.js";
import type {
  APIMessageComponentInteraction,
  APIMessageTopLevelComponent,
  ComponentType,
  MessageFlags,
} from "discord-api-types/v10";
import { hasProperty } from "./internal/values.js";
import type { StateStore } from "./store.js";

export declare const viewHandle: unique symbol;

/** A mounted view. */
export interface ViewInstance {
  readonly id: string;
}

/**
 * A view that can be restored after a restart. Register it in a module's `views` so Harmonia can
 * find its saved instances.
 *
 * @typeParam Handle - What `mount()` and `app.views` return for this view.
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

const responseMarker = Symbol.for("harmonia.view");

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

/** Where a view's message is. */
export interface ViewTarget {
  channelId: string;
  messageId: string;
}

/** A Components V2 message for either transport. */
export interface ViewMessage {
  flags: MessageFlags.IsComponentsV2;
  components: APIMessageTopLevelComponent[];
  allowedMentions: NonNullable<InteractionReplyOptions["allowedMentions"]>;
  files?: InteractionReplyOptions["files"];
}

/** The interaction that opens a view. */
export interface ViewMount {
  userId: string;
  /** When the interaction was created, in Unix milliseconds. */
  createdAt: number;
  ephemeral: boolean;
  send(message: ViewMessage): Promise<ViewTarget>;
  /** Edits the sent message. Discord allows this for 15 minutes after `createdAt`. */
  edit(message: ViewMessage): Promise<void>;
}

/** Someone using one of a view's controls. */
export interface ViewClick extends ViewTarget {
  /** The Discord.js interaction, or Discord's payload over HTTP. */
  interaction: MessageComponentInteraction | APIMessageComponentInteraction;
  customId: string;
  componentType: ComponentType;
  userId: string;
  /** What a select menu submitted. Empty for buttons. */
  values: readonly string[];
  /** Edits the view's message. */
  update(message: ViewMessage): Promise<void>;
  /** Replies only to the user who clicked. */
  tell(content: string): Promise<void>;
}

/** What Harmonia gives an integration, on the Gateway and over HTTP. */
export interface IntegrationContext {
  state: StateStore;
  /** The registered definitions that belong to this integration. */
  views: readonly ViewDefinition[];
  /** Whether views can stay in memory. When `false`, each interaction gets its own runtime. */
  resident: boolean;
  /** Edits a message without an interaction. */
  edit(target: ViewTarget, message: ViewMessage): Promise<void>;
  /** Asks the host to call `wake(id)` at `deadline`, in Unix milliseconds. */
  schedule?(id: string, deadline: number): Promise<void>;
  /** Reports a failure that no caller can catch. */
  report(cause: unknown): void;
}

export interface IntegrationRuntime {
  mount(view: ViewResponse, context: ViewMount): Promise<ViewInstance>;
  dispatch(click: ViewClick): Promise<void>;
  get(definition: ViewDefinition, id: string): Promise<ViewInstance | undefined>;
  /** Expires the view if its idle deadline has passed. */
  wake(id: string): Promise<void>;
  detach(): Promise<void>;
}

/** Renders views for a UI framework. Harmonia starts it the first time one of its views is used. */
export interface Integration {
  /** Unique. Harmonia routes clicks whose custom ID starts with `name:` to this integration. */
  readonly name: string;
  create(context: IntegrationContext): IntegrationRuntime;
}

/** Finds the integration that rendered a control. */
export function ownerOf(customId: string, integrations: Iterable<Integration>) {
  for (const integration of integrations)
    if (customId.startsWith(`${integration.name}:`)) return integration;
}
