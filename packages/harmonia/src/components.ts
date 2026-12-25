import { ComponentType } from "discord-api-types/v10";
import {
  type ChannelType,
  type GuildMember,
  type APIButtonComponentWithCustomId,
  type APIChannelSelectComponent,
  type APIMentionableSelectComponent,
  type APIModalInteractionResponseCallbackData,
  type APIRoleSelectComponent,
  type APIStringSelectComponent,
  type APIUserSelectComponent,
  type ButtonInteraction,
  type ChannelSelectMenuInteraction,
  type MentionableSelectMenuInteraction,
  type ModalMessageModalSubmitInteraction,
  type ModalSubmitInteraction,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
  type User,
  type UserSelectMenuInteraction,
} from "discord.js";

import {
  validateResponsePolicy,
  type ButtonInput,
  type ComponentConsume,
  type ComponentLifetime,
  type ComponentState,
  type ComponentStateInput,
  type Create,
  type ModalContent,
  type SelectInput,
  type StringSelectInput,
} from "./component-settings.js";
import type { FieldMap, InferFields } from "./fields.js";
import type { AnyGuard, GuardedContext } from "./guards.js";
import type { HandlerContext } from "./handler-context.js";
import {
  buttonPayload,
  modalPayload,
  nativeSelectPayload,
  stringSelectPayload,
} from "./internal/component-payloads.js";
import { defineComponent, type Draft } from "./internal/drafts.js";
import type { Cooldown } from "./messages.js";
import type { FailedFormContext, FormContext, ModalForm, ModalResult } from "./modal-form.js";
import type { PagesDefinition } from "./page-settings.js";
import type { ComponentResponse } from "./responses.js";
import type { SchemaOutput, StandardSchemaV1 } from "./schema.js";

/** What every component definition has. */
export interface ComponentDefinitionBase<
  StateSchema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> {
  readonly id: string;
  readonly state?: StateSchema;
  readonly guards?: Guards;
  readonly cooldown?: Cooldown;
  readonly consume?: ComponentConsume;
  readonly lifetime?: ComponentLifetime;
  readonly defer?: boolean;
  readonly update?: boolean;
  readonly ephemeral?: boolean;
  readonly onError?: ComponentErrorHandler<any, any, any>;
  readonly componentKind: ComponentKind;
  runtime?: ComponentRuntime;
}

/** The kinds of components. */
export type ComponentKind =
  | "button"
  | "string-select"
  | "user-select"
  | "role-select"
  | "channel-select"
  | "mentionable-select"
  | "modal";

/** Finishes the components that Discord.js sends by itself. A `Harmonia` app has one. */
export interface ComponentRuntime {
  serialize(draft: Draft): object;
}

/** What a component's `run` receives, except for `guards`. */
export type ComponentRouteContext<
  Schema extends StandardSchemaV1 | undefined,
  Interaction,
  Extra extends object = object,
> = HandlerContext<Interaction> &
  Extra & {
    /** The data that it was created with, or `undefined` if there's no schema. */
    state: ComponentState<Schema>;
  };

/** What a component's `run` receives. */
export type ComponentContext<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Extra extends object = object,
> = ComponentRouteContext<Schema, Interaction, Extra> & GuardedContext<Guards>;

/** Returns the reply when a component's guard or `run` throws. */
export type ComponentErrorHandler<
  Schema extends StandardSchemaV1 | undefined,
  Interaction,
  Extra extends object = object,
> = (
  context: ComponentRouteContext<Schema, Interaction, Extra> & {
    /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
    error: Error;
  },
) => ComponentResponse | Promise<ComponentResponse>;

interface CommonComponentConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> {
  /** A unique ID, saved with every instance. Renaming it breaks buttons already sent. */
  id: string;
  /**
   * Validates the data that's saved for `run`. Works with Zod, Valibot, ArkType and any other
   * Standard Schema library.
   */
  state?: Schema;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
  /**
   * How long people wait after using this, such as `"10m"`, or an object to change who waits and
   * what they see. It doesn't count if a guard says no or something throws.
   *
   * @defaultValue No cooldown.
   */
  cooldown?: Cooldown;
  /**
   * Use `"once"` to delete an instance before `run`, so only the first click counts. It stays
   * deleted if `run` fails.
   *
   * @defaultValue "many"
   */
  consume?: ComponentConsume;
  /**
   * How long an instance works after it's created.
   *
   * @defaultValue "24h"
   */
  lifetime?: ComponentLifetime;
  /**
   * Acknowledges the interaction after guards pass and before `run`, for work that takes over three
   * seconds.
   *
   * @defaultValue false
   */
  defer?: boolean;
  /**
   * Edits the message that has the button or select menu instead of replying. For a modal, that's
   * the message whose button opened it. Can't be combined with `ephemeral`.
   *
   * @defaultValue false
   */
  update?: boolean;
  /**
   * Shows replies only to the user who clicked.
   *
   * @defaultValue false
   */
  ephemeral?: boolean;
}

/** What a button's `run` answers. With a `modal`, that's the submission. */
type ButtonAnswered<Fields extends FieldMap | undefined> = Fields extends FieldMap
  ? ModalMessageModalSubmitInteraction
  : ButtonInteraction;

/** Options for {@link button}. */
export interface ButtonConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Fields extends FieldMap | undefined,
> extends CommonComponentConfig<Schema, Guards> {
  /**
   * Opens before `run`, which gets its `fields`. Create it with `modal()`, without an `id` or `run`.
   * Guards run before it opens, and again when it's submitted.
   */
  modal?: ModalForm<Fields>;
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: ComponentErrorHandler<
    Schema,
    ButtonInteraction | ButtonAnswered<Fields>,
    FailedFormContext<Fields>
  >;
  /** Handles a click and returns the reply. */
  run(
    context: ComponentContext<Schema, Guards, ButtonAnswered<Fields>, FormContext<Fields>>,
  ): ComponentResponse | Promise<ComponentResponse>;
}

/** A button. Define one with {@link button}, then call it to create one to send. */
export interface ButtonDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
>
  extends
    ComponentDefinitionBase<Schema, Guards>,
    Create<ButtonInput<Schema>, APIButtonComponentWithCustomId> {
  readonly componentKind: "button";
  readonly modal?: ModalForm;
  readonly onError?: ButtonConfig<Schema, Guards, any>["onError"];
  readonly run: ButtonConfig<Schema, Guards, any>["run"];
}

/**
 * Defines a button. Register it in a module's `components`, then call it to create one.
 *
 * @param config - The button's ID, settings and click handler.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const approve = button({
 *   id: "approve",
 *   state: z.object({ request: z.string() }),
 *   update: true,
 *   run: ({ state }) => ({ content: `Approved ${state.request}.`, components: [] }),
 * });
 *
 * // In a handler:
 * const button = approve({ label: "Approve", state: { request: "PTO" } });
 * return { content: "PTO on Friday?", components: [ui.row(button)] };
 * ```
 */
export function button<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
  const Fields extends FieldMap | undefined = undefined,
>(config: ButtonConfig<Schema, Guards, Fields>): ButtonDefinition<Schema, Guards> {
  return define(config, "button", buttonPayload);
}

/** Options for {@link stringSelect}. */
export interface StringSelectConfig<
  ValueSchema extends StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommonComponentConfig<StateSchema, Guards> {
  /** Validates each picked value. */
  value: ValueSchema;
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: ComponentErrorHandler<
    StateSchema,
    StringSelectMenuInteraction,
    { values: SchemaOutput<ValueSchema>[] }
  >;
  /** Handles a selection and returns the reply. `values` has the validated values. */
  run(
    context: ComponentContext<
      StateSchema,
      Guards,
      StringSelectMenuInteraction,
      { values: SchemaOutput<ValueSchema>[] }
    >,
  ): ComponentResponse | Promise<ComponentResponse>;
}

/** A menu of your own items. Define one with {@link stringSelect}, then call it to create one. */
export interface StringSelectDefinition<
  ValueSchema extends StandardSchemaV1 = StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
>
  extends
    ComponentDefinitionBase<StateSchema, Guards>,
    Create<StringSelectInput<StateSchema>, APIStringSelectComponent> {
  readonly componentKind: "string-select";
  readonly value: ValueSchema;
  readonly onError?: StringSelectConfig<ValueSchema, StateSchema, Guards>["onError"];
  readonly run: StringSelectConfig<ValueSchema, StateSchema, Guards>["run"];
}

/**
 * Defines a select menu of your own items, which you pass when you create one.
 *
 * @param config - The menu's ID, settings and handler. `value` validates each picked value.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const pickPlan = stringSelect({
 *   id: "pick-plan",
 *   value: z.enum(["free", "pro"]),
 *   run: ({ values }) => `You picked ${values[0]}.`,
 * });
 *
 * // In a handler:
 * const menu = pickPlan({
 *   options: [
 *     { label: "Free", value: "free" },
 *     { label: "Pro", value: "pro" },
 *   ],
 * });
 * return { components: [ui.row(menu)] };
 * ```
 */
export function stringSelect<
  ValueSchema extends StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: StringSelectConfig<ValueSchema, StateSchema, Guards>,
): StringSelectDefinition<ValueSchema, StateSchema, Guards> {
  return define(config, "string-select", stringSelectPayload);
}

interface NativeSelectConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Value,
> extends CommonComponentConfig<Schema, Guards> {
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: ComponentErrorHandler<Schema, Interaction, { values: Value[] }>;
  /** Handles a selection and returns the reply. `values` has the picked items. */
  run(
    context: ComponentContext<Schema, Guards, Interaction, { values: Value[] }>,
  ): ComponentResponse | Promise<ComponentResponse>;
}

interface NativeSelectDefinition<
  Kind extends ComponentKind,
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Value,
  Data,
>
  extends ComponentDefinitionBase<Schema, Guards>, Create<SelectInput<Schema>, Data> {
  readonly componentKind: Kind;
  readonly onError?: NativeSelectConfig<Schema, Guards, Interaction, Value>["onError"];
  readonly run: NativeSelectConfig<Schema, Guards, Interaction, Value>["run"];
}

/** A menu of users. Define one with {@link userSelect}. */
export type UserSelectDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> = NativeSelectDefinition<
  "user-select",
  Schema,
  Guards,
  UserSelectMenuInteraction,
  UserSelectValue,
  APIUserSelectComponent
>;

/** A server member if the bot is in the server, otherwise a user. */
export type UserSelectValue = User | GuildMember;

/** A menu of roles. Define one with {@link roleSelect}. */
export type RoleSelectDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> = NativeSelectDefinition<
  "role-select",
  Schema,
  Guards,
  RoleSelectMenuInteraction,
  RoleSelectValue,
  APIRoleSelectComponent
>;

/** A picked role. */
export type RoleSelectValue = NonNullable<ReturnType<RoleSelectMenuInteraction["roles"]["get"]>>;

/** A menu of channels. Define one with {@link channelSelect}. */
export type ChannelSelectDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> = NativeSelectDefinition<
  "channel-select",
  Schema,
  Guards,
  ChannelSelectMenuInteraction,
  ChannelSelectValue,
  APIChannelSelectComponent
> & { channelTypes?: readonly ChannelType[] };

/** A picked channel. */
export type ChannelSelectValue =
  ChannelSelectMenuInteraction["channels"] extends ReadonlyMap<string, infer Value> ? Value : never;

/** A menu of users and roles. Define one with {@link mentionableSelect}. */
export type MentionableSelectDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> = NativeSelectDefinition<
  "mentionable-select",
  Schema,
  Guards,
  MentionableSelectMenuInteraction,
  MentionableSelectValue,
  APIMentionableSelectComponent
>;

/** A picked member, user or role. */
export type MentionableSelectValue =
  | User
  | GuildMember
  | NonNullable<ReturnType<MentionableSelectMenuInteraction["roles"]["get"]>>;

/**
 * Defines a menu of the server's users.
 *
 * @param config - The menu's ID, settings and handler. `values` has Discord.js members or users.
 * @returns The definition.
 */
export function userSelect<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: NativeSelectConfig<Schema, Guards, UserSelectMenuInteraction, UserSelectValue>,
): UserSelectDefinition<Schema, Guards> {
  return define(config, "user-select", (customId, options) =>
    nativeSelectPayload(customId, options, ComponentType.UserSelect),
  );
}

/**
 * Defines a menu of the server's roles.
 *
 * @param config - The menu's ID, settings and handler. `values` has Discord.js roles.
 * @returns The definition.
 */
export function roleSelect<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: NativeSelectConfig<Schema, Guards, RoleSelectMenuInteraction, RoleSelectValue>,
): RoleSelectDefinition<Schema, Guards> {
  return define(config, "role-select", (customId, options) =>
    nativeSelectPayload(customId, options, ComponentType.RoleSelect),
  );
}

/**
 * Defines a menu of the server's channels.
 *
 * @param config - The menu's ID, settings and handler. `channelTypes` limits which channels show.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const pickChannel = channelSelect({
 *   id: "pick-channel",
 *   channelTypes: [ChannelType.GuildText],
 *   run: ({ values }) => `You picked <#${values[0]!.id}>.`,
 * });
 * ```
 */
export function channelSelect<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: NativeSelectConfig<Schema, Guards, ChannelSelectMenuInteraction, ChannelSelectValue> & {
    channelTypes?: readonly ChannelType[];
  },
): ChannelSelectDefinition<Schema, Guards> {
  return define(config, "channel-select", (customId, options) =>
    nativeSelectPayload(customId, options, ComponentType.ChannelSelect, config.channelTypes),
  );
}

/**
 * Defines a menu of the server's users and roles.
 *
 * @param config - The menu's ID, settings and handler. `values` has members, users and roles.
 * @returns The definition.
 */
export function mentionableSelect<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: NativeSelectConfig<
    Schema,
    Guards,
    MentionableSelectMenuInteraction,
    MentionableSelectValue
  >,
): MentionableSelectDefinition<Schema, Guards> {
  return define(config, "mentionable-select", (customId, options) =>
    nativeSelectPayload(customId, options, ComponentType.MentionableSelect),
  );
}

/** Options for {@link modal}. */
export interface ModalConfig<
  Schema extends StandardSchemaV1 | undefined,
  Fields extends FieldMap,
  Guards extends readonly AnyGuard[] | undefined,
>
  extends CommonComponentConfig<Schema, Guards>, ModalContent {
  /** What the user fills in. Each key names the value in `run`'s `fields`. */
  fields: Fields;
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: ComponentErrorHandler<Schema, ModalSubmitInteraction, { fields: InferFields<Fields> }>;
  /** Handles a submission and returns the reply. `fields` has what the user entered. */
  run(
    context: ComponentContext<
      Schema,
      Guards,
      ModalSubmitInteraction,
      { fields: InferFields<Fields> }
    >,
  ): ComponentResponse | Promise<ComponentResponse>;
}

/** A modal. Define one with {@link modal}, then call it to create one to return. */
export interface ModalDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Fields extends FieldMap = FieldMap,
  Guards extends readonly AnyGuard[] | undefined = undefined,
>
  extends
    ComponentDefinitionBase<Schema, Guards>,
    Create<ComponentStateInput<Schema>, APIModalInteractionResponseCallbackData>,
    ModalContent {
  readonly componentKind: "modal";
  readonly fields: Fields;
  readonly onError?: ModalConfig<Schema, Fields, Guards>["onError"];
  readonly run: ModalConfig<Schema, Fields, Guards>["run"];
}

/**
 * Defines a modal for the `modal` of a command or button, whose `run` gets the `fields`.
 *
 * @param config - The modal's title and fields.
 * @returns The modal. Several commands and buttons can use the same one.
 *
 * @example
 * ```ts
 * const problem = modal({
 *   title: "Report a problem",
 *   fields: { details: field.paragraph("What happened?") },
 * });
 *
 * const report = command({
 *   name: "report",
 *   description: "Report a problem",
 *   modal: problem,
 *   run: ({ fields }) => ephemeral(`Thanks! You wrote: ${fields.details}`),
 * });
 * ```
 */
export function modal<const Fields extends FieldMap>(config: ModalForm<Fields>): ModalForm<Fields>;
/**
 * Defines a modal. Register it in a module's `components`, then call it in a handler and return the
 * result.
 *
 * @param config - The modal's ID, title, fields and submission handler.
 * @returns The definition.
 *
 * @example
 * ```ts
 * const feedback = modal({
 *   id: "feedback",
 *   title: "Share feedback",
 *   fields: { details: field.paragraph("What happened?") },
 *   run: ({ fields }) => ephemeral(`Thanks! You wrote: ${fields.details}`),
 * });
 *
 * // In a command, button or select menu:
 * return feedback();
 * ```
 */
export function modal<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Fields extends FieldMap = FieldMap,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: ModalConfig<Schema, Fields, Guards>,
): ModalResult<Fields, ModalDefinition<Schema, Fields, Guards>>;
export function modal(config: ModalForm | ModalConfig<any, any, any>) {
  if (!config.run) return config;
  return define<ModalDefinition<any, any, any>>(config, "modal", (customId, _options, texts) =>
    modalPayload(customId, config, texts),
  );
}

/** Any button, select menu, modal or pages. */
export type AnyComponentDefinition =
  | ButtonDefinition<any, any>
  | StringSelectDefinition<any, any, any>
  | UserSelectDefinition<any, any>
  | RoleSelectDefinition<any, any>
  | ChannelSelectDefinition<any, any>
  | MentionableSelectDefinition<any, any>
  | ModalDefinition<any, any, any>
  | PagesDefinition;

function define<Definition extends AnyComponentDefinition>(
  config: Pick<ComponentDefinitionBase<any, any>, "id" | "update" | "ephemeral" | "runtime">,
  componentKind: Definition["componentKind"],
  build: Parameters<typeof defineComponent>[1],
): Definition {
  validateResponsePolicy(config);
  return defineComponent({ ...config, componentKind }, build, (draft, { id, runtime }) => {
    if (!runtime) throw new Error(`Register ${id} in a module's \`components\` before using it`);
    return runtime.serialize(draft);
  });
}

export function bindComponent(definition: AnyComponentDefinition, runtime: ComponentRuntime): void {
  if (definition.runtime && definition.runtime !== runtime) {
    throw new Error(`Component ${definition.id} is already bound to another Harmonia instance`);
  }
  definition.runtime = runtime;
}
