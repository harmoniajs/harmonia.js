import { ButtonStyle, ComponentType } from "discord-api-types/v10";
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
  type ModalSubmitInteraction,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
  type User,
  type UserSelectMenuInteraction,
} from "discord.js";

import type { FieldDescriptor } from "./field-descriptor.js";
import type { FieldMap, InferFields } from "./fields.js";
import type { AnyGuard, GuardExtensions } from "./guards.js";
import { isPrimitive } from "./internal/values.js";
import type { ComponentResponse } from "./responses.js";
import type { SchemaInput, SchemaOutput, StandardSchemaV1 } from "./schema.js";
import { assertLifetime } from "./store.js";
import type { BoundMount } from "./integrations.js";

/** Milliseconds, a duration such as `"10m"` or `"7d"`, or `null` for no expiry. */
export type ComponentLifetime = `${number}${"s" | "m" | "h" | "d"}` | number | null;
/** `"once"` for a component that works one time, or `"many"`. */
export type ComponentConsume = "once" | "many";
/** Blurple, grey, green or red. */
export type ButtonStyleName = "primary" | "secondary" | "success" | "danger";

/** What every component handler receives. */
export interface ComponentInteractionContext {
  /** The Discord.js interaction. */
  interaction:
    | ButtonInteraction
    | StringSelectMenuInteraction
    | UserSelectMenuInteraction
    | RoleSelectMenuInteraction
    | ChannelSelectMenuInteraction
    | MentionableSelectMenuInteraction
    | ModalSubmitInteraction;
}

/** What every component definition has. */
export interface ComponentDefinitionBase<
  StateSchema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> {
  readonly id: string;
  readonly state?: StateSchema;
  readonly guards?: Guards;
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

/** What a handler receives as `state`: the schema's output. */
export type ComponentState<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? SchemaOutput<Schema> : undefined;

/** What `make()` and `open()` take as `state`: the schema's input. */
export type ComponentStateInput<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? { state: SchemaInput<Schema> } : { state?: never };

export type ComponentStateInputValue<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? SchemaInput<Schema> : undefined;

/** Who can use a component: one user, or everyone who sees it. */
export type DirectOwnership =
  | { ownerId: string; shared?: never }
  | { ownerId?: never; shared: true };

export interface ComponentOwnership {
  ownerId?: string;
  shared: boolean;
}

export interface ComponentRuntime {
  mint<Schema extends StandardSchemaV1 | undefined, Guards extends readonly AnyGuard[] | undefined>(
    definition: ComponentDefinitionBase<Schema, Guards>,
    state: ComponentStateInputValue<Schema>,
    ownership: ComponentOwnership,
  ): Promise<string>;
}

/** How a button looks. It needs a label, an emoji or both. */
export interface ButtonMakeOptions {
  /** The button's text, up to 80 characters. */
  label?: string;
  /** A Unicode emoji shown before the label. */
  emoji?: string;
  /**
   * The button's color.
   *
   * @defaultValue "secondary"
   */
  style?: ButtonStyleName;
  /**
   * Shows the button greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

export type DirectButtonMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  ButtonMakeOptions & ComponentStateInput<Schema> & DirectOwnership;

export type BoundButtonMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  ButtonMakeOptions & ComponentStateInput<Schema>;

/** What a component handler receives, before guards add their values. */
export type ComponentRouteContext<
  Schema extends StandardSchemaV1 | undefined,
  Interaction,
  Extra extends object = object,
> = ComponentInteractionContext &
  Extra & {
    /** The Discord.js interaction. */
    interaction: Interaction;
    /** The data saved by `make()` or `open()`, or `undefined` if there's no schema. */
    state: ComponentState<Schema>;
    /** Creates a button or select menu that only this user can use. */
    make: BoundMake;
    /** Creates a modal that only this user can submit. Return it to show it. */
    open: BoundOpen;
    /** Sends a view and returns its handle. */
    mount: BoundMount;
  };

/** What a component's `run` receives, including values from its guards. */
export type ComponentContext<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Extra extends object = object,
> = ComponentRouteContext<Schema, Interaction, Extra> & GuardExtensions<Guards>;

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
   * Validates the data that `make()` or `open()` saves for `run`. Works with Zod, Valibot, ArkType
   * and any other Standard Schema library.
   */
  state?: Schema;
  /** Checks that run in order before `run`, after the module's guards. */
  guards?: Guards;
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
   * Acknowledges the interaction before guards and `run`, for work that takes over three seconds.
   *
   * @defaultValue false
   */
  defer?: boolean;
  /**
   * Edits the message that has the button or select menu instead of replying. Can't be combined
   * with `ephemeral`.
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

/** Options for {@link button}. */
export interface ButtonConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommonComponentConfig<Schema, Guards> {
  /**
   * Returns the reply when a guard or `run` throws. If it returns nothing, the module's `onError`
   * runs.
   */
  onError?: ComponentErrorHandler<Schema, ButtonInteraction>;
  /** Handles a click and returns the reply. */
  run(
    context: ComponentContext<Schema, Guards, ButtonInteraction>,
  ): ComponentResponse | Promise<ComponentResponse>;
}

/** A button. Create one with {@link button}. */
export interface ButtonDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> extends ComponentDefinitionBase<Schema, Guards> {
  readonly componentKind: "button";
  readonly onError?: ComponentErrorHandler<Schema, ButtonInteraction>;
  readonly run: ButtonConfig<Schema, Guards>["run"];
  /**
   * Creates a button outside a handler, or for someone else.
   *
   * @param options - The label, style, state, and `ownerId` or `shared: true`.
   * @returns The button, for an action row.
   */
  make(options: DirectButtonMakeOptions<Schema>): Promise<APIButtonComponentWithCustomId>;
}

/**
 * Defines a button. Register it in a module's `components`, then create one with `make()`.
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
 * await make(approve, { label: "Approve", state: { request: "PTO" } });
 * ```
 */
export function button<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(config: ButtonConfig<Schema, Guards>): ButtonDefinition<Schema, Guards> {
  const definition: ButtonDefinition<Schema, Guards> = {
    ...config,
    componentKind: "button",
    async make(options) {
      return buttonPayload(await mint(definition, options), options);
    },
  };
  validateResponsePolicy(definition);
  return definition;
}

/** Settings for one select menu. */
export interface SelectMakeOptions {
  /** The text shown before anything is picked, up to 150 characters. */
  placeholder?: string;
  /**
   * The fewest items the user has to pick.
   *
   * @defaultValue 1
   */
  minValues?: number;
  /**
   * The most items the user can pick, up to 25.
   *
   * @defaultValue 1
   */
  maxValues?: number;
  /**
   * Shows the menu greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

/** An item in a string select menu. */
export interface StringSelectChoice {
  /** The text the user sees, up to 100 characters. */
  label: string;
  /** The value the handler receives, up to 100 characters. */
  value: string;
  /** Smaller text under the label, up to 100 characters. */
  description?: string;
  /** A Unicode emoji shown before the label. */
  emoji?: string;
  /** Picks the item when the menu first shows. */
  default?: boolean;
}

export type DirectStringSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  BoundStringSelectMakeOptions<Schema> & DirectOwnership;

export type BoundStringSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  SelectMakeOptions &
    ComponentStateInput<Schema> & {
      /** The menu's 1 to 25 items. */
      options: readonly StringSelectChoice[];
    };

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

/** A menu of your own items. Create one with {@link stringSelect}. */
export interface StringSelectDefinition<
  ValueSchema extends StandardSchemaV1 = StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> extends ComponentDefinitionBase<StateSchema, Guards> {
  readonly componentKind: "string-select";
  readonly value: ValueSchema;
  readonly onError?: StringSelectConfig<ValueSchema, StateSchema, Guards>["onError"];
  readonly run: StringSelectConfig<ValueSchema, StateSchema, Guards>["run"];
  /**
   * Creates a menu outside a handler, or for someone else.
   *
   * @param options - The items, state, and `ownerId` or `shared: true`.
   * @returns The menu, for an action row.
   */
  make(options: DirectStringSelectMakeOptions<StateSchema>): Promise<APIStringSelectComponent>;
}

/**
 * Defines a select menu of your own items, which you pass to `make()`.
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
 * await make(pickPlan, {
 *   options: [
 *     { label: "Free", value: "free" },
 *     { label: "Pro", value: "pro" },
 *   ],
 * });
 * ```
 */
export function stringSelect<
  ValueSchema extends StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined = undefined,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(
  config: StringSelectConfig<ValueSchema, StateSchema, Guards>,
): StringSelectDefinition<ValueSchema, StateSchema, Guards> {
  const definition: StringSelectDefinition<ValueSchema, StateSchema, Guards> = {
    ...config,
    componentKind: "string-select",
    async make(options) {
      return stringSelectPayload(await mint(definition, options), options);
    },
  };
  validateResponsePolicy(definition);
  return definition;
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

export type BoundNativeSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  SelectMakeOptions & ComponentStateInput<Schema>;

type DirectNativeSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  BoundNativeSelectMakeOptions<Schema> & DirectOwnership;

interface NativeSelectDefinition<
  Kind extends ComponentKind,
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Value,
  Data,
> extends ComponentDefinitionBase<Schema, Guards> {
  readonly componentKind: Kind;
  readonly onError?: NativeSelectConfig<Schema, Guards, Interaction, Value>["onError"];
  readonly run: NativeSelectConfig<Schema, Guards, Interaction, Value>["run"];
  /**
   * Creates a menu outside a handler, or for someone else.
   *
   * @param options - The state, and `ownerId` or `shared: true`.
   * @returns The menu, for an action row.
   */
  make(options: DirectNativeSelectMakeOptions<Schema>): Promise<Data>;
}

/** A menu of users. Create one with {@link userSelect}. */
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

/** A menu of roles. Create one with {@link roleSelect}. */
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

/** A menu of channels. Create one with {@link channelSelect}. */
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

/** A menu of users and roles. Create one with {@link mentionableSelect}. */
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
  const definition: UserSelectDefinition<Schema, Guards> = {
    ...config,
    componentKind: "user-select",
    async make(options) {
      return nativeSelectPayload(
        await mint(definition, options),
        options,
        ComponentType.UserSelect,
      );
    },
  };
  validateResponsePolicy(definition);
  return definition;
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
  const definition: RoleSelectDefinition<Schema, Guards> = {
    ...config,
    componentKind: "role-select",
    async make(options) {
      return nativeSelectPayload(
        await mint(definition, options),
        options,
        ComponentType.RoleSelect,
      );
    },
  };
  validateResponsePolicy(definition);
  return definition;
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
  const definition: ChannelSelectDefinition<Schema, Guards> = {
    ...config,
    componentKind: "channel-select",
    async make(options) {
      return nativeSelectPayload(
        await mint(definition, options),
        options,
        ComponentType.ChannelSelect,
        config.channelTypes,
      );
    },
  };
  validateResponsePolicy(definition);
  return definition;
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
  const definition: MentionableSelectDefinition<Schema, Guards> = {
    ...config,
    componentKind: "mentionable-select",
    async make(options) {
      return nativeSelectPayload(
        await mint(definition, options),
        options,
        ComponentType.MentionableSelect,
      );
    },
  };
  validateResponsePolicy(definition);
  return definition;
}

/** What a modal shows besides its fields. */
export interface ModalContent {
  /** The modal's title, up to 45 characters. */
  readonly title: string;
  /** Text above the fields. Supports Markdown. */
  readonly content?: string;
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

/** A modal. Create one with {@link modal}. */
export interface ModalDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Fields extends FieldMap = FieldMap,
  Guards extends readonly AnyGuard[] | undefined = undefined,
>
  extends ComponentDefinitionBase<Schema, Guards>, ModalContent {
  readonly componentKind: "modal";
  readonly fields: Fields;
  readonly onError?: ModalConfig<Schema, Fields, Guards>["onError"];
  readonly run: ModalConfig<Schema, Fields, Guards>["run"];
  /**
   * Creates a modal outside a handler. Show it with `interaction.showModal()`.
   *
   * @param options - The state, and `ownerId` or `shared: true`.
   * @returns The modal.
   */
  open(
    options: ComponentStateInput<Schema> & DirectOwnership,
  ): Promise<APIModalInteractionResponseCallbackData>;
}

/**
 * Defines a modal. Register it in a module's `components`, then return `open()` from a handler.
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
 * return open(feedback);
 * ```
 */
export function modal<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Fields extends FieldMap = FieldMap,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(config: ModalConfig<Schema, Fields, Guards>): ModalDefinition<Schema, Fields, Guards> {
  const definition: ModalDefinition<Schema, Fields, Guards> = {
    ...config,
    componentKind: "modal",
    async open(options) {
      return modalPayload(await mint(definition, options), definition);
    },
  };
  validateResponsePolicy(definition);
  return definition;
}

/** Any button, select menu or modal. */
export type AnyComponentDefinition =
  | ButtonDefinition<any, any>
  | StringSelectDefinition<any, any, any>
  | UserSelectDefinition<any, any>
  | RoleSelectDefinition<any, any>
  | ChannelSelectDefinition<any, any>
  | MentionableSelectDefinition<any, any>
  | ModalDefinition<any, any, any>;

export interface ComponentMaker<Options extends object, Result> {
  make(options: Options & DirectOwnership): Promise<Result>;
}

export interface ComponentOpener<Options extends object, Result> {
  open(options: Options & DirectOwnership): Promise<Result>;
}

/** Lets a call leave out its options if none are required. */
export type OptionalArguments<Options extends object> =
  Record<never, never> extends Options ? [options?: Options] : [options: Options];

/** Creates a button or select menu for the user of the current interaction. */
export interface BoundMake {
  /**
   * Creates a button or select menu that only this user can use.
   *
   * @param definition - The component's definition, registered in a module's `components`.
   * @param options - How it looks, and its state if it has a schema.
   * @returns The component, for an action row.
   */
  <Options extends object, Result>(
    definition: ComponentMaker<Options, Result>,
    ...options: OptionalArguments<NoInfer<Options>>
  ): Promise<Result>;
}

/** Creates a modal for the user of the current interaction. */
export interface BoundOpen {
  /**
   * Creates a modal that only this user can submit. Return it to show it.
   *
   * @param definition - The modal's definition, registered in a module's `components`.
   * @param options - Its state, if it has a schema.
   * @returns The modal.
   */
  <Options extends object, Result>(
    definition: ComponentOpener<Options, Result>,
    ...options: OptionalArguments<NoInfer<Options>>
  ): Promise<Result>;
}

export function bindComponent(definition: AnyComponentDefinition, runtime: ComponentRuntime): void {
  if (definition.runtime && definition.runtime !== runtime) {
    throw new Error(`Component ${definition.id} is already bound to another Harmonia instance`);
  }
  definition.runtime = runtime;
}

export function lifetimeMs(lifetime: ComponentLifetime | undefined): number | null {
  if (lifetime === null) return null;
  if (isPrimitive(lifetime, "number")) {
    assertLifetime(lifetime);
    return lifetime;
  }

  const value = lifetime ?? "24h";
  const match = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!match) throw new Error(`Invalid component lifetime: ${value}`);
  const amount = Number(match[1]);
  const unit = match[2];
  let result: number;
  switch (unit) {
    case "s":
      result = amount * 1_000;
      break;
    case "m":
      result = amount * 60_000;
      break;
    case "h":
      result = amount * 3_600_000;
      break;
    case "d":
      result = amount * 86_400_000;
      break;
    default:
      throw new Error(`Invalid component lifetime unit: ${unit}`);
  }
  assertLifetime(result);
  return result;
}

export function modalPayload(
  customId: string,
  { title, content, fields }: ModalContent & { fields: Record<string, FieldDescriptor<any, any>> },
): APIModalInteractionResponseCallbackData {
  const labels = Object.entries(fields).map(([key, field]) => field.toJSON(key));
  return {
    custom_id: customId,
    title,
    components: content ? [{ type: ComponentType.TextDisplay, content }, ...labels] : labels,
  };
}

export const stringSelectOptions = (options: readonly StringSelectChoice[]) =>
  options.map(({ emoji, ...option }) => ({
    ...option,
    emoji: emoji ? { name: emoji } : undefined,
  }));

export function stringSelectPayload(
  customId: string,
  options: SelectMakeOptions & { options: readonly StringSelectChoice[] },
): APIStringSelectComponent {
  return {
    type: ComponentType.StringSelect,
    custom_id: customId,
    options: stringSelectOptions(options.options),
    placeholder: options.placeholder,
    min_values: options.minValues,
    max_values: options.maxValues,
    disabled: options.disabled,
  };
}

export function buttonPayload(
  customId: string,
  options: ButtonMakeOptions,
): APIButtonComponentWithCustomId {
  const style = buttonStyle(options.style ?? "secondary");
  if (!options.label && !options.emoji) throw new Error("Button requires a label or emoji");

  return {
    type: ComponentType.Button,
    custom_id: customId,
    style,
    label: options.label,
    emoji: options.emoji ? { name: options.emoji } : undefined,
    disabled: options.disabled,
  };
}

type NativeSelect =
  | APIUserSelectComponent
  | APIRoleSelectComponent
  | APIChannelSelectComponent
  | APIMentionableSelectComponent;

export function nativeSelectPayload<Type extends NativeSelect["type"]>(
  customId: string,
  options: SelectMakeOptions,
  type: Type,
  channelTypes?: readonly ChannelType[],
): Extract<NativeSelect, { type: Type }> {
  return {
    type,
    custom_id: customId,
    placeholder: options.placeholder,
    min_values: options.minValues,
    max_values: options.maxValues,
    disabled: options.disabled,
    channel_types: channelTypes,
  } as Extract<NativeSelect, { type: Type }>;
}

async function mint<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
>(
  definition: ComponentDefinitionBase<Schema, Guards>,
  options: ComponentStateInput<Schema> & { ownerId?: string; shared?: boolean },
): Promise<string> {
  if (!definition.runtime) {
    throw new Error(`Component ${definition.id} is not registered with a Harmonia instance`);
  }
  if (!options.ownerId && options.shared !== true) {
    throw new Error("Direct component construction requires ownerId or shared: true");
  }

  const state = options.state as ComponentStateInputValue<Schema>;
  return definition.runtime.mint(definition, state, {
    ownerId: options.ownerId,
    shared: options.shared === true,
  });
}

function buttonStyle(
  style: ButtonStyleName,
): Exclude<ButtonStyle, ButtonStyle.Link | ButtonStyle.Premium> {
  const styles = {
    primary: ButtonStyle.Primary,
    secondary: ButtonStyle.Secondary,
    success: ButtonStyle.Success,
    danger: ButtonStyle.Danger,
  } satisfies Record<ButtonStyleName, Exclude<ButtonStyle, ButtonStyle.Link | ButtonStyle.Premium>>;
  return styles[style];
}

export function validateResponsePolicy(definition: {
  update?: boolean;
  ephemeral?: boolean;
}): void {
  if (definition.update && definition.ephemeral) {
    throw new Error("update: true cannot be combined with ephemeral: true");
  }
}
