import type {
  APIMessageTopLevelComponent,
  ComponentType,
  MessageFlags,
} from "discord-api-types/v10";
import type { ModalContent } from "./component-settings.js";
import type { FieldDescriptor, InferFields } from "./field-descriptor.js";
import type { HttpFile } from "./http-replies.js";
import { hasProperty } from "./internal/values.js";
import type { StateStore } from "./store.js";

export type { InferFields } from "./field-descriptor.js";
export type { StandardSchemaV1 } from "./schema.js";
export type { StateStore } from "./store.js";

/**
 * The runtimes an app uses, for the types that depend on them. Importing `harmonia.js` adds the
 * Gateway, and importing `harmonia.js/http` adds HTTP, which doesn't need discord.js.
 */
export interface Runtimes {}

/** Picks a type from the runtimes that an app uses. */
type OfRuntimes<Key extends string> = Runtimes[keyof Runtimes] extends {
  [Name in Key]: infer Value;
}
  ? Value
  : never;

/** A click: the Discord.js interaction, or Discord's payload over HTTP. */
export type ClickInteraction = OfRuntimes<"interaction">;

/** A submitted modal: the Discord.js interaction, or Discord's payload over HTTP. */
export type SubmitInteraction = OfRuntimes<"submission">;

/** As functions, because TypeScript combines what those take with `&` instead of `|`. */
type Contexts = {
  [Name in keyof Runtimes]: Runtimes[Name] extends { context: infer Context }
    ? (context: Context) => void
    : never;
}[keyof Runtimes];

/**
 * What a view's handlers receive besides the click: `bot`, `api`, and `env` over HTTP. In an app
 * that uses both runtimes, it has what either of them gives.
 */
export type ViewContext = Contexts extends (context: infer Context extends object) => void
  ? Context
  : never;

/** Holds a view's handle type. It doesn't exist at runtime. */
export declare const viewHandle: unique symbol;

/** A view that was sent. */
export interface ViewInstance {
  /** Identifies the view. Save it to find a durable view later. */
  readonly id: string;
}

/**
 * A view that keeps working after a restart. Register it in `views`.
 *
 * @typeParam Handle - What `mount()` returns for this view.
 */
export interface ViewDefinition<Handle extends ViewInstance = ViewInstance> {
  /** A unique ID, saved with every instance. */
  readonly id: string;
  /** The integration that renders the view. */
  readonly integration: Integration;
  readonly [viewHandle]?: Handle;
}

/** Who can use a view: one user, or everyone who sees it. */
export type ViewMountOptions =
  | {
      /**
       * The only user who can use the view's controls.
       *
       * @defaultValue The user who opened it. If the bot sent it, everyone can use it.
       */
      ownerId?: string;
      shared?: false;
    }
  | {
      ownerId?: never;
      /**
       * Lets everyone use the view's controls.
       *
       * @defaultValue false
       */
      shared?: boolean;
    };

const responseMarker = Symbol.for("harmonia.view");

/**
 * A view to send. Return it from a handler or pass it to `mount()`.
 *
 * @typeParam Handle - What `mount()` returns for this view.
 */
export interface ViewResponse<Handle extends ViewInstance = ViewInstance> {
  readonly [responseMarker]: true;
  /** The integration that renders the view. */
  readonly integration: Integration;
  /** Who can use the view. */
  readonly options: ViewMountOptions;
  readonly [viewHandle]?: Handle;
}

/** The handle type of a view or definition. */
export type ViewHandle<View extends ViewResponse | ViewDefinition> = NonNullable<
  View[typeof viewHandle]
>;

/**
 * Creates a view for a handler to return. For integration authors.
 *
 * @param integration - The integration that renders the view.
 * @param options - Who can use the view.
 * @param data - Anything the integration needs to render it.
 * @returns The view.
 */
export function createViewResponse<Data extends object, Handle extends ViewInstance>(
  integration: Integration,
  options: ViewMountOptions,
  data: Data,
): ViewResponse<Handle> & Data {
  return { ...data, [responseMarker]: true, integration, options };
}

/**
 * Checks whether a value is a view.
 *
 * @param value - Anything a handler returned.
 * @returns Whether it came from {@link createViewResponse}.
 */
export function isViewResponse<Value>(value: Value): value is Value & ViewResponse {
  return hasProperty(value, responseMarker, (marker): marker is true => marker === true);
}

/** Marks a view that `mount()` sent. It doesn't exist at runtime. */
declare const mounted: unique symbol;

/** A view that `mount()` sent. */
export type MountedView<Handle extends ViewInstance = ViewInstance> = Handle & {
  readonly [mounted]: true;
};

/** Sends a view as the reply. */
export interface BoundMount {
  /**
   * Sends a view as the reply.
   *
   * @param view - The view, such as Solid's `view()`.
   * @returns The view's handle, to update or end it. Return it from the handler as well, since it's
   * the reply.
   */
  <View extends ViewResponse>(view: View): Promise<MountedView<ViewHandle<View>>>;
}

/** The message that shows a view. */
export interface ViewTarget {
  /** The channel's ID. */
  channelId: string;
  /** The message's ID. */
  messageId: string;
}

/** Who a message can notify. */
export interface AllowedMentions {
  /** Notifies everyone mentioned in the text, for these kinds of mentions. */
  parse?: readonly ("users" | "roles" | "everyone")[];
  /** The IDs of the users to notify. */
  users?: readonly string[];
  /** The IDs of the roles to notify. */
  roles?: readonly string[];
  /** Whether to notify the author of the message that this one replies to. */
  repliedUser?: boolean;
}

/** A Components V2 message that works on the Gateway and over HTTP. */
export interface ViewMessage {
  /** Marks the message as Components V2. */
  flags: MessageFlags.IsComponentsV2;
  /** The message's top-level components. */
  components: APIMessageTopLevelComponent[];
  /** Who the message can notify. */
  allowedMentions: AllowedMentions;
  /** Files to upload. */
  files?: Runtimes extends { gateway: { files: infer Files } } ? Files : readonly HttpFile[];
}

/** What opens a view: an interaction, or `bot.mount()`. */
export interface ViewMount {
  /** The user who opened the view, or `null` if the bot did. */
  userId: string | null;
  /** When the interaction was created, in Unix milliseconds. */
  createdAt: number;
  /** Whether only that user can see the message. */
  ephemeral: boolean;
  /** Sends the message and returns where it is. */
  send(message: ViewMessage): Promise<ViewTarget>;
  /**
   * Edits the message through the interaction. Discord allows this for 15 minutes after `createdAt`.
   * Without an interaction, the bot has to edit it by itself.
   */
  edit?(message: ViewMessage): Promise<void>;
}

/** Why someone can't use a view: it ended, it's someone else's, or it changed as they clicked. */
export type ViewRefusal = "expired" | "notYours" | "changed";

/** A modal's fields by key. Create them with `field`. */
export type ViewFields = Readonly<Record<string, FieldDescriptor<any, any>>>;

/** A modal that a button of a view opens. */
export interface ViewModal extends ModalContent {
  /** What to ask for, by the key that the handler receives. */
  readonly fields: ViewFields;
}

/** A click on one of a view's controls, or the submission of a modal that a button opened. */
export interface ViewClick extends ViewTarget {
  /** What the runtime gives the view's handlers. Pass it on to them. */
  context: ViewContext;
  /** The Discord.js interaction, or Discord's payload over HTTP. */
  interaction: ClickInteraction | SubmitInteraction;
  /** The control's custom ID. A modal has the one of its button. */
  customId: string;
  /** The kind of control. Missing for a modal. */
  componentType?: ComponentType;
  /** The user who clicked. */
  userId: string;
  /** What the user picked in a select menu. Empty for buttons and modals. */
  values: readonly string[];
  /** Reads the fields of a modal. Missing for anything else. */
  read?<Fields extends ViewFields>(fields: Fields): InferFields<Fields>;
  /** Opens a modal instead of updating the message. Only works as the first response. */
  open(modal: ViewModal): Promise<void>;
  /** Edits the view's message. */
  update(message: ViewMessage): Promise<void>;
  /**
   * Edits the message again after `update()`, and resolves once Discord has done it. Only over HTTP,
   * where `update()` resolves sooner and can arrive after a later one.
   */
  edit?(message: ViewMessage): Promise<void>;
  /** Tells the user why their click didn't count, with the app's own `messages` if it has them. */
  refuse(reason: ViewRefusal): Promise<void>;
  /** Replies privately to the user who clicked. */
  tell(content: string): Promise<void>;
}

/** What Harmonia gives an integration. */
export interface IntegrationContext {
  /** Where to save views. */
  state: StateStore;
  /** The registered definitions that belong to the integration. */
  views: readonly ViewDefinition[];
  /** Whether views can stay in memory. If not, every request gets a new runtime. */
  resident: boolean;
  /** Edits a message without an interaction. */
  edit(target: ViewTarget, message: ViewMessage): Promise<void>;
  /** Asks for `wake(id)` to be called at `deadline`, in Unix milliseconds. */
  schedule?(id: string, deadline: number): Promise<void>;
  /** Reports an error that nothing else can catch. */
  report(cause: unknown): void;
}

/** An integration's views while the app runs. */
export interface IntegrationRuntime {
  /** Sends a view. */
  mount(view: ViewResponse, context: ViewMount): Promise<ViewInstance>;
  /** Handles a click or a submitted modal. */
  dispatch(click: ViewClick): Promise<void>;
  /** Finds a saved view. Resolves to `undefined` if it has ended or expired. */
  get(definition: ViewDefinition, id: string): Promise<ViewInstance | undefined>;
  /** Ends the view if its idle time is up. */
  wake(id: string): Promise<void>;
  /** Closes every view that's still in memory. Running handlers get time to finish first. */
  detach(): Promise<void>;
}

/** Renders views for a UI framework. */
export interface Integration {
  /** A unique name. Clicks go to the integration whose name starts the custom ID, as in `name:`. */
  readonly name: string;
  /** Starts the integration, the first time one of its views is used. */
  create(context: IntegrationContext): IntegrationRuntime;
}

/**
 * Finds the integration that rendered a control.
 *
 * @param customId - The control's custom ID.
 * @param integrations - The integrations to search.
 * @returns The integration, or `undefined` if none of them did.
 */
export function ownerOf(customId: string, integrations: Iterable<Integration>) {
  for (const integration of integrations)
    if (customId.startsWith(`${integration.name}:`)) return integration;
}
