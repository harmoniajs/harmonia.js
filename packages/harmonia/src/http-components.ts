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
import { readFields, type InferFields, type SubmittedModal } from "./field-descriptor.js";
import type { HttpFieldMap } from "./http-fields.js";
import type { GuardCheck } from "./http-guards.js";
import type { Handler, HandlerContext, WithModal } from "./http-handlers.js";
import type { HttpOptionValues } from "./http-options.js";
import {
  buttonPayload,
  modalPayload,
  nativeSelectPayload,
  stringSelectPayload,
} from "./internal/component-payloads.js";
import { parseSelectValues } from "./internal/component-state.js";
import { defineComponent } from "./internal/drafts.js";
import type { ModalTexts } from "./locale-texts.js";
import type { ModalForm, ModalResult } from "./modal-form.js";
import type { SchemaOutput, StandardSchemaV1 } from "./schema.js";

type Schema = StandardSchemaV1 | undefined;
type Submission = APIMessageComponentInteraction | APIModalSubmitInteraction;
type Checks<Interaction extends Submission> = readonly GuardCheck<ComponentContext<Interaction>>[];
/** If a button has a modal, its guards run for the click and for the submission. */
type ButtonChecks<Fields> = Checks<
  | APIMessageComponentButtonInteraction
  | (Fields extends HttpFieldMap ? APIModalSubmitInteraction : never)
>;
type SelectChecks = Checks<APIMessageComponentSelectMenuInteraction>;
type ModalChecks = Checks<APIModalSubmitInteraction>;

/** What a button, select menu or modal receives. */
export interface ComponentContext<Interaction extends Submission = Submission> extends Omit<
  HandlerContext,
  "interaction"
> {
  /** Discord's interaction payload. */
  interaction: Interaction;
}

interface ComponentSettings<State extends Schema> {
  /** A unique ID, saved with every instance. Renaming it breaks buttons already sent. */
  readonly id: string;
  /**
   * Validates the data that's saved for `run`. Works with Zod, Valibot, ArkType and any other
   * Standard Schema library.
   */
  readonly state?: State;
  /**
   * How long an instance works after it's created.
   *
   * @defaultValue "24h"
   */
  readonly lifetime?: ComponentLifetime;
  /**
   * Use `"once"` to delete an instance before `run`, so only the first click counts. It stays
   * deleted if `run` fails.
   *
   * @defaultValue "many"
   */
  readonly consume?: ComponentConsume;
  /**
   * Edits the message that the interaction came from instead of replying. Can't be combined with
   * `ephemeral`.
   *
   * @defaultValue false
   */
  readonly update?: boolean;
}

interface ComponentConfig<
  State extends Schema,
  Interaction extends Submission,
  Extra extends object,
  Guards extends Checks<Interaction>,
  Fields extends HttpFieldMap | undefined = undefined,
>
  extends
    ComponentSettings<State>,
    Handler<
      ComponentContext<Interaction> & { state: ComponentState<State> } & Extra,
      Guards,
      Fields
    > {}

/** A button, select menu or modal. Call it to create one to send. */
export interface HttpComponent<Options extends object = never, Data = unknown>
  extends Create<Options, Data>, ComponentSettings<Schema>, Handler<ComponentContext> {
  /** The kind of component. */
  readonly type: ComponentType | "modal" | "pages";
  /** Only a button can have one. */
  readonly modal?: ModalForm;
  /** @internal */
  read(interaction: Submission, shared: boolean): object | Promise<object>;
}

function define<Options extends object, Data>(
  config: ComponentSettings<Schema>,
  type: HttpComponent["type"],
  build: (customId: string, options: Options, texts?: ModalTexts) => Data & object,
  read: (interaction: Submission) => object | Promise<object>,
): HttpComponent<Options, Data> {
  validateResponsePolicy(config);
  // Dispatch checks the interaction's type before it runs any guards.
  return defineComponent({ ...config, type, read }, build, (_, { id }) => {
    throw new Error(`Return ${id}() from a handler, or send it with \`bot\` or \`api\``);
  });
}

interface ButtonConfig<
  State extends Schema,
  Guards extends ButtonChecks<Fields>,
  Fields extends HttpFieldMap | undefined,
>
  extends
    ComponentConfig<State, APIMessageComponentButtonInteraction, object, Guards, Fields>,
    WithModal<Fields> {}

/**
 * Defines a button. Register it in `components`, then call it to create one.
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
  State extends Schema = undefined,
  const Fields extends HttpFieldMap | undefined = undefined,
  const Guards extends ButtonChecks<Fields> = ButtonChecks<Fields>,
>(
  config: ButtonConfig<State, Guards, Fields>,
): HttpComponent<ButtonInput<State>, APIButtonComponentWithCustomId> {
  const modal: ModalForm<any> | undefined = config.modal;
  return define(config, ComponentType.Button, buttonPayload, (interaction) =>
    modal && interaction.type === InteractionType.ModalSubmit ? readForm(modal, interaction) : {},
  );
}

type SelectConfig<State extends Schema, Value, Guards extends SelectChecks> = ComponentConfig<
  State,
  APIMessageComponentSelectMenuInteraction,
  {
    /** What the user picked, in order. */
    values: Value[];
  },
  Guards
>;

/**
 * Defines a select menu of your own items, which you pass when you create one.
 *
 * @param config - The menu's ID, settings and handler. `value` validates each picked value.
 * @returns The definition.
 */
export function stringSelect<
  Value extends StandardSchemaV1,
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, SchemaOutput<Value>, Guards> & { readonly value: Value },
): HttpComponent<StringSelectInput<State>, APIStringSelectComponent> {
  return define(
    config,
    ComponentType.StringSelect,
    (customId, options: StringSelectInput<State>) => stringSelectPayload(customId, options),
    async (interaction) => ({
      values: await parseSelectValues(config.value, selection(interaction).values),
    }),
  );
}

/**
 * Defines a menu of the server's users.
 *
 * @param config - The menu's ID, settings and handler. `values` has Discord's user payloads.
 * @returns The definition.
 */
export function userSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIUser, Guards>,
): HttpComponent<SelectInput<State>, APIUserSelectComponent> {
  return nativeSelect(config, ComponentType.UserSelect, ({ users }, id) => users?.[id]);
}

/**
 * Defines a menu of the server's roles.
 *
 * @param config - The menu's ID, settings and handler. `values` has Discord's role payloads.
 * @returns The definition.
 */
export function roleSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIRole, Guards>,
): HttpComponent<SelectInput<State>, APIRoleSelectComponent> {
  return nativeSelect(config, ComponentType.RoleSelect, ({ roles }, id) => roles?.[id]);
}

/**
 * Defines a menu of the server's channels.
 *
 * @param config - The menu's ID, settings and handler. `channelTypes` limits which channels show,
 * and `values` has Discord's partial channel payloads.
 * @returns The definition.
 */
export function channelSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIInteractionDataResolvedChannel, Guards> & {
    readonly channelTypes?: readonly ChannelType[];
  },
): HttpComponent<SelectInput<State>, APIChannelSelectComponent> {
  return nativeSelect(
    config,
    ComponentType.ChannelSelect,
    ({ channels }, id) => channels?.[id],
    config.channelTypes,
  );
}

/**
 * Defines a menu of the server's users and roles.
 *
 * @param config - The menu's ID, settings and handler. `values` has Discord's user and role
 * payloads.
 * @returns The definition.
 */
export function mentionableSelect<
  State extends Schema = undefined,
  const Guards extends SelectChecks = SelectChecks,
>(
  config: SelectConfig<State, APIUser | APIRole, Guards>,
): HttpComponent<SelectInput<State>, APIMentionableSelectComponent> {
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
    (customId, options: SelectInput<State>) =>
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

interface ModalConfig<State extends Schema, Fields extends HttpFieldMap, Guards extends ModalChecks>
  extends
    ModalContent,
    ComponentConfig<
      State,
      APIModalSubmitInteraction,
      {
        /** What the user entered, by the keys of the modal's `fields`. */
        fields: InferFields<Fields>;
      },
      Guards
    > {
  /** What the user fills in. Each key names the value in `run`'s `fields`. */
  readonly fields: Fields;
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
export function modal<const Fields extends HttpFieldMap>(
  config: ModalForm<Fields>,
): ModalForm<Fields>;
/**
 * Defines a modal. Register it in `components`, then call it in a handler and return the result.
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
  const Fields extends HttpFieldMap,
  State extends Schema = undefined,
  const Guards extends ModalChecks = ModalChecks,
>(
  config: ModalConfig<State, Fields, Guards>,
): ModalResult<
  Fields,
  HttpComponent<ComponentStateInput<State>, APIModalInteractionResponseCallbackData>
>;
export function modal(
  config: ModalForm<HttpFieldMap> | ModalConfig<Schema, HttpFieldMap, ModalChecks>,
) {
  if (!config.run) return config;
  return define(
    config,
    "modal",
    (customId, _options, texts) => modalPayload(customId, config, texts),
    (interaction) => readForm(config, interaction),
  );
}

/** Reads what the user entered in a modal. */
export const readForm = ({ fields }: Pick<ModalForm, "fields">, interaction: Submission) => ({
  fields: readFields(fields, submittedModal(interaction)),
});

export function submittedModal({ data }: Submission): SubmittedModal<HttpOptionValues> {
  if (!("components" in data)) throw new Error("Expected a modal submission");
  const { users, roles, channels, attachments } = data.resolved ?? {};
  const components = data.components.flatMap((component) =>
    component.type === ComponentType.Label ? component.component : [],
  );
  return {
    component: (id) => components.find(({ custom_id }) => custom_id === id),
    find: {
      user: (id) => users?.[id],
      role: (id) => roles?.[id],
      channel: (id) => channels?.[id],
      mentionable: (id) => users?.[id] ?? roles?.[id],
      attachment: (id) => attachments?.[id],
    },
  };
}
