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

import type { FieldMap, InferFields } from "./fields.js";
import type { AnyGuard, GuardExtensions } from "./guards.js";
import { isPrimitive } from "./internal/values.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";
import type { SchemaInput, SchemaOutput, StandardSchemaV1 } from "./schema.js";
import { assertLifetime } from "./store.js";
import type { BoundMount, ViewResponse } from "./integrations.js";

export type ComponentLifetime = `${number}${"s" | "m" | "h" | "d"}` | number | null;
export type ComponentConsume = "once" | "many";
export type ButtonStyleName = "primary" | "secondary" | "success" | "danger";

export interface ComponentInteractionContext {
  interaction:
    | ButtonInteraction
    | StringSelectMenuInteraction
    | UserSelectMenuInteraction
    | RoleSelectMenuInteraction
    | ChannelSelectMenuInteraction
    | MentionableSelectMenuInteraction
    | ModalSubmitInteraction;
}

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

export type ComponentKind =
  | "button"
  | "string-select"
  | "user-select"
  | "role-select"
  | "channel-select"
  | "mentionable-select"
  | "modal";

export type ComponentState<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? SchemaOutput<Schema> : undefined;

export type ComponentStateInput<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? { state: SchemaInput<Schema> } : { state?: never };

export type ComponentStateInputValue<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? SchemaInput<Schema> : undefined;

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

export interface ButtonMakeOptions {
  label?: string;
  emoji?: string;
  style?: ButtonStyleName;
  disabled?: boolean;
}

export type DirectButtonMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  ButtonMakeOptions & ComponentStateInput<Schema> & DirectOwnership;

export type BoundButtonMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  ButtonMakeOptions & ComponentStateInput<Schema>;

export type ComponentResponse =
  | ResponseValue
  | WrappedResponse
  | ViewResponse
  | APIModalInteractionResponseCallbackData;

export type ComponentRouteContext<
  Schema extends StandardSchemaV1 | undefined,
  Interaction,
  Extra extends object = object,
> = ComponentInteractionContext &
  Extra & {
    interaction: Interaction;
    state: ComponentState<Schema>;
    make: BoundMake;
    open: BoundOpen;
    mount: BoundMount;
  };

export type ComponentContext<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
  Interaction,
  Extra extends object = object,
> = ComponentRouteContext<Schema, Interaction, Extra> & GuardExtensions<Guards>;

export type ComponentErrorHandler<
  Schema extends StandardSchemaV1 | undefined,
  Interaction,
  Extra extends object = object,
> = (
  context: ComponentRouteContext<Schema, Interaction, Extra> & {
    /** The thrown value, or an `Error` with it as `cause` if it isn't one. */
    error: Error;
  },
) => ComponentResponse | Promise<ComponentResponse>;

interface CommonComponentConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> {
  id: string;
  state?: Schema;
  guards?: Guards;
  consume?: ComponentConsume;
  lifetime?: ComponentLifetime;
  defer?: boolean;
  update?: boolean;
  ephemeral?: boolean;
}

export interface ButtonConfig<
  Schema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommonComponentConfig<Schema, Guards> {
  onError?: ComponentErrorHandler<Schema, ButtonInteraction>;
  run(
    context: ComponentContext<Schema, Guards, ButtonInteraction>,
  ): ComponentResponse | Promise<ComponentResponse>;
}

export interface ButtonDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> extends ComponentDefinitionBase<Schema, Guards> {
  readonly componentKind: "button";
  readonly onError?: ComponentErrorHandler<Schema, ButtonInteraction>;
  readonly run: ButtonConfig<Schema, Guards>["run"];
  make(options: DirectButtonMakeOptions<Schema>): Promise<APIButtonComponentWithCustomId>;
}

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

export interface SelectMakeOptions {
  placeholder?: string;
  minValues?: number;
  maxValues?: number;
  disabled?: boolean;
}

export interface StringSelectChoice {
  label: string;
  value: string;
  description?: string;
  emoji?: string;
  default?: boolean;
}

export type DirectStringSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  BoundStringSelectMakeOptions<Schema> & DirectOwnership;

export type BoundStringSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  SelectMakeOptions & ComponentStateInput<Schema> & { options: readonly StringSelectChoice[] };

export interface StringSelectConfig<
  ValueSchema extends StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommonComponentConfig<StateSchema, Guards> {
  value: ValueSchema;
  onError?: ComponentErrorHandler<
    StateSchema,
    StringSelectMenuInteraction,
    { values: SchemaOutput<ValueSchema>[] }
  >;
  run(
    context: ComponentContext<
      StateSchema,
      Guards,
      StringSelectMenuInteraction,
      { values: SchemaOutput<ValueSchema>[] }
    >,
  ): ComponentResponse | Promise<ComponentResponse>;
}

export interface StringSelectDefinition<
  ValueSchema extends StandardSchemaV1 = StandardSchemaV1,
  StateSchema extends StandardSchemaV1 | undefined = undefined,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> extends ComponentDefinitionBase<StateSchema, Guards> {
  readonly componentKind: "string-select";
  readonly value: ValueSchema;
  readonly onError?: StringSelectConfig<ValueSchema, StateSchema, Guards>["onError"];
  readonly run: StringSelectConfig<ValueSchema, StateSchema, Guards>["run"];
  make(options: DirectStringSelectMakeOptions<StateSchema>): Promise<APIStringSelectComponent>;
}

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
  onError?: ComponentErrorHandler<Schema, Interaction, { values: Value[] }>;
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
  make(options: DirectNativeSelectMakeOptions<Schema>): Promise<Data>;
}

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

export type UserSelectValue = User | GuildMember;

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

export type RoleSelectValue = NonNullable<ReturnType<RoleSelectMenuInteraction["roles"]["get"]>>;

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

export type ChannelSelectValue =
  ChannelSelectMenuInteraction["channels"] extends ReadonlyMap<string, infer Value> ? Value : never;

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

export type MentionableSelectValue =
  | User
  | GuildMember
  | NonNullable<ReturnType<MentionableSelectMenuInteraction["roles"]["get"]>>;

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

export interface ModalConfig<
  Schema extends StandardSchemaV1 | undefined,
  Fields extends FieldMap,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommonComponentConfig<Schema, Guards> {
  title: string;
  fields: Fields;
  onError?: ComponentErrorHandler<Schema, ModalSubmitInteraction, { fields: InferFields<Fields> }>;
  run(
    context: ComponentContext<
      Schema,
      Guards,
      ModalSubmitInteraction,
      { fields: InferFields<Fields> }
    >,
  ): ComponentResponse | Promise<ComponentResponse>;
}

export interface ModalDefinition<
  Schema extends StandardSchemaV1 | undefined = undefined,
  Fields extends FieldMap = FieldMap,
  Guards extends readonly AnyGuard[] | undefined = undefined,
> extends ComponentDefinitionBase<Schema, Guards> {
  readonly componentKind: "modal";
  readonly title: string;
  readonly fields: Fields;
  readonly onError?: ModalConfig<Schema, Fields, Guards>["onError"];
  readonly run: ModalConfig<Schema, Fields, Guards>["run"];
  open(
    options: ComponentStateInput<Schema> & DirectOwnership,
  ): Promise<APIModalInteractionResponseCallbackData>;
}

export function modal<
  Schema extends StandardSchemaV1 | undefined = undefined,
  const Fields extends FieldMap = FieldMap,
  const Guards extends readonly AnyGuard[] | undefined = undefined,
>(config: ModalConfig<Schema, Fields, Guards>): ModalDefinition<Schema, Fields, Guards> {
  const definition: ModalDefinition<Schema, Fields, Guards> = {
    ...config,
    componentKind: "modal",
    async open(options) {
      return modalPayload(await mint(definition, options), definition.title, definition.fields);
    },
  };
  validateResponsePolicy(definition);
  return definition;
}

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

/** Lets a call omit its options when none are required. */
export type OptionalArguments<Options extends object> =
  Record<never, never> extends Options ? [options?: Options] : [options: Options];

export interface BoundMake {
  <Options extends object, Result>(
    definition: ComponentMaker<Options, Result>,
    ...options: OptionalArguments<NoInfer<Options>>
  ): Promise<Result>;
}

export interface BoundOpen {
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
  title: string,
  fields: FieldMap,
): APIModalInteractionResponseCallbackData {
  return {
    custom_id: customId,
    title,
    components: Object.entries(fields).map(([name, field]) => field.toRow(name)),
  };
}

export function stringSelectPayload(
  customId: string,
  options: SelectMakeOptions & { options: readonly StringSelectChoice[] },
): APIStringSelectComponent {
  return {
    type: ComponentType.StringSelect,
    custom_id: customId,
    options: options.options.map((option) => ({
      ...option,
      emoji: option.emoji ? { name: option.emoji } : undefined,
    })),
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
