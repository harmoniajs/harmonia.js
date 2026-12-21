import {
  ComponentType,
  InteractionType,
  type APIButtonComponentWithCustomId,
  type APIChannelSelectComponent,
  type APIInteractionDataResolvedChannel,
  type APIMentionableSelectComponent,
  type APIMessageComponentButtonInteraction,
  type APIMessageComponentInteraction,
  type APIMessageComponentSelectMenuInteraction,
  type APIModalInteractionResponseCallbackData,
  type APIModalSubmitInteraction,
  type APIRole,
  type APIRoleSelectComponent,
  type APIStringSelectComponent,
  type APIUser,
  type APIUserSelectComponent,
  type ChannelType,
} from "discord-api-types/v10";
import {
  buttonPayload,
  modalPayload,
  nativeSelectPayload,
  stringSelectPayload,
  validateResponsePolicy,
  type BoundButtonMakeOptions,
  type BoundNativeSelectMakeOptions,
  type BoundStringSelectMakeOptions,
  type ComponentConsume,
  type ComponentLifetime,
  type ComponentState,
  type ComponentStateInput,
} from "./components.js";
import type { FieldMap, InferFields } from "./fields.js";
import type { GuardCheck } from "./http-guards.js";
import type { Handler, HandlerContext } from "./http-handlers.js";
import { parseSelectValues } from "./internal/component-state.js";
import type { SchemaOutput, StandardSchemaV1 } from "./schema.js";

type Schema = StandardSchemaV1 | undefined;
type Submission = APIMessageComponentInteraction | APIModalSubmitInteraction;
type Checks<Interaction extends Submission> = readonly GuardCheck<ComponentContext<Interaction>>[];
type ButtonChecks = Checks<APIMessageComponentButtonInteraction>;
type SelectChecks = Checks<APIMessageComponentSelectMenuInteraction>;
type ModalChecks = Checks<APIModalSubmitInteraction>;

/** The context of a button, select menu or modal. */
export interface ComponentContext<Interaction extends Submission = Submission> extends Omit<
  HandlerContext,
  "interaction"
> {
  /** The interaction payload from Discord. */
  interaction: Interaction;
}

interface ComponentSettings<State extends Schema> {
  /** Identifies the definition in saved controls, so keep it stable. */
  readonly id: string;
  /** Validates the data that `make()` or `open()` saves for `run`. */
  readonly state?: State;
  /** How long an instance works. @defaultValue "24h" */
  readonly lifetime?: ComponentLifetime;
  /** `"once"` removes an instance before `run`, so only one submission is handled. */
  readonly consume?: ComponentConsume;
  /** Edits the message that has the control instead of sending a reply. */
  readonly update?: boolean;
}

interface ComponentConfig<
  State extends Schema,
  Interaction extends Submission,
  Extra extends object,
  Guards extends Checks<Interaction>,
>
  extends
    ComponentSettings<State>,
    Handler<ComponentContext<Interaction> & { state: ComponentState<State> } & Extra, Guards> {}

/** A control or modal for {@link createHandler}. Create instances with `make()` or `open()`. */
export interface HttpComponent<Options extends object = never, Data = unknown>
  extends ComponentSettings<Schema>, Handler<ComponentContext> {
  readonly type: ComponentType | "modal";
  /** @internal */
  build(customId: string, options: Options): Data;
  /** @internal */
  read(interaction: Submission): object | Promise<object>;
}

function define<
  State extends Schema,
  Interaction extends Submission,
  Extra extends object,
  Guards extends Checks<Interaction>,
  Options extends object,
  Data,
>(
  config: ComponentConfig<State, Interaction, Extra, Guards>,
  type: HttpComponent["type"],
  build: (customId: string, options: Options) => Data,
  read: (interaction: Submission) => Extra | Promise<Extra>,
): HttpComponent<Options, Data> {
  validateResponsePolicy(config);
  // Dispatch checks the interaction's type before it runs any guards.
  return { ...config, type, build, read } as HttpComponent<Options, Data>;
}

/**
 * Defines a button.
 *
 * @param config - The button's stable ID, settings and click handler.
 * @returns The definition, for `components` and `make()`.
 *
 * @example
 * ```ts
 * const approve = button({
 *   id: "approve",
 *   state: z.object({ request: z.string() }),
 *   update: true,
 *   run: ({ state }) => `Approved ${state.request}.`,
 * });
 *
 * // In a handler:
 * await make(approve, { label: "Approve", state: { request: "PTO" } });
 * ```
 */
export function button<
  State extends Schema = undefined,
  const Guards extends ButtonChecks = ButtonChecks,
>(
  config: ComponentConfig<State, APIMessageComponentButtonInteraction, object, Guards>,
): HttpComponent<BoundButtonMakeOptions<State>, APIButtonComponentWithCustomId> {
  return define(config, ComponentType.Button, buttonPayload, () => ({}));
}

type SelectConfig<State extends Schema, Value, Guards extends SelectChecks> = ComponentConfig<
  State,
  APIMessageComponentSelectMenuInteraction,
  {
    /** The selection, in the order the user made it. */
    values: Value[];
  },
  Guards
>;

/**
 * Defines a select menu with your own choices. Pass them to `make()`.
 *
 * @param config - The menu's stable ID, settings and handler. `value` validates each selection.
 * @returns The definition, for `components` and `make()`.
 */
export function stringSelect<
  Value extends StandardSchemaV1,
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, SchemaOutput<Value>, Guards> & { readonly value: Value },
): HttpComponent<BoundStringSelectMakeOptions<State>, APIStringSelectComponent> {
  return define(config, ComponentType.StringSelect, stringSelectPayload, async (interaction) => ({
    values: await parseSelectValues(config.value, selection(interaction).values),
  }));
}

/**
 * Defines a menu of users. `values` are Discord's user payloads.
 *
 * @param config - The menu's stable ID, settings and handler.
 * @returns The definition, for `components` and `make()`.
 */
export function userSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIUser, Guards>,
): HttpComponent<BoundNativeSelectMakeOptions<State>, APIUserSelectComponent> {
  return nativeSelect(config, ComponentType.UserSelect, ({ users }, id) => users?.[id]);
}

/**
 * Defines a menu of roles. `values` are Discord's role payloads.
 *
 * @param config - The menu's stable ID, settings and handler.
 * @returns The definition, for `components` and `make()`.
 */
export function roleSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIRole, Guards>,
): HttpComponent<BoundNativeSelectMakeOptions<State>, APIRoleSelectComponent> {
  return nativeSelect(config, ComponentType.RoleSelect, ({ roles }, id) => roles?.[id]);
}

/**
 * Defines a menu of channels. `values` are Discord's partial channel payloads.
 *
 * @param config - The menu's stable ID, settings and handler. `channelTypes` limits the choices.
 * @returns The definition, for `components` and `make()`.
 */
export function channelSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIInteractionDataResolvedChannel, Guards> & {
    readonly channelTypes?: readonly ChannelType[];
  },
): HttpComponent<BoundNativeSelectMakeOptions<State>, APIChannelSelectComponent> {
  return nativeSelect(
    config,
    ComponentType.ChannelSelect,
    ({ channels }, id) => channels?.[id],
    config.channelTypes,
  );
}

/**
 * Defines a menu of users and roles. `values` are Discord's user and role payloads.
 *
 * @param config - The menu's stable ID, settings and handler.
 * @returns The definition, for `components` and `make()`.
 */
export function mentionableSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIUser | APIRole, Guards>,
): HttpComponent<BoundNativeSelectMakeOptions<State>, APIMentionableSelectComponent> {
  return nativeSelect(
    config,
    ComponentType.MentionableSelect,
    ({ users, roles }, id) => users?.[id] ?? roles?.[id],
  );
}

interface Resolved {
  users?: Record<string, APIUser>;
  roles?: Record<string, APIRole>;
  channels?: Record<string, APIInteractionDataResolvedChannel>;
}

function nativeSelect<
  Type extends Parameters<typeof nativeSelectPayload>[2],
  State extends Schema,
  Value,
  Guards extends SelectChecks,
>(
  config: SelectConfig<State, Value, Guards>,
  type: Type,
  resolve: (resolved: Resolved, id: string) => Value | undefined,
  channelTypes?: readonly ChannelType[],
) {
  return define(
    config,
    type,
    (customId, options: BoundNativeSelectMakeOptions<State>) =>
      nativeSelectPayload(customId, options, type, channelTypes),
    (interaction) => {
      const data = selection(interaction);
      const resolved = "resolved" in data ? data.resolved : {};
      const values = data.values.map((id) => {
        const value = resolve(resolved, id);
        if (value === undefined) throw new Error(`Discord did not resolve ${id}`);
        return value;
      });
      return { values };
    },
  );
}

function selection({ data }: Submission) {
  if (!("values" in data)) throw new Error("Expected a select menu submission");
  return data;
}

interface ModalConfig<
  State extends Schema,
  Fields extends FieldMap,
  Guards extends ModalChecks,
> extends ComponentConfig<
  State,
  APIModalSubmitInteraction,
  { fields: InferFields<Fields> },
  Guards
> {
  readonly title: string;
  /** The text inputs. Their keys name the values in `run`'s `fields`. */
  readonly fields: Fields;
}

/**
 * Defines a modal.
 *
 * @param config - The modal's stable ID, title, fields and submission handler.
 * @returns The definition, for `components` and `open()`.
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
 * // In a handler:
 * return open(feedback);
 * ```
 */
export function modal<
  const Fields extends FieldMap,
  State extends Schema = undefined,
  const Guards extends ModalChecks = ModalChecks,
>(
  config: ModalConfig<State, Fields, Guards>,
): HttpComponent<ComponentStateInput<State>, APIModalInteractionResponseCallbackData> {
  const { title, fields } = config;
  return define(
    config,
    "modal",
    (customId) => modalPayload(customId, title, fields),
    (interaction) => ({ fields: parseFields(fields, interaction) }),
  );
}

function parseFields<Fields extends FieldMap>(fields: Fields, interaction: Submission) {
  if (interaction.type !== InteractionType.ModalSubmit)
    throw new Error("Expected a modal submission");
  const inputs = new Map<string, string>();
  for (const row of interaction.data.components) {
    if (row.type !== ComponentType.ActionRow) continue;
    for (const input of row.components) inputs.set(input.custom_id, input.value);
  }
  const values = Object.entries(fields).map(([name, field]) => {
    const value = inputs.get(field.data.customId ?? name);
    if (value === undefined && field.required) throw new Error(`Discord did not send ${name}`);
    return [name, field.parse(value ?? "")];
  });
  return Object.fromEntries(values) as InferFields<Fields>;
}
