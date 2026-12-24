import {
  ApplicationCommandOptionType,
  ComponentType,
  type APIInteractionDataResolved,
  type APIModalInteractionResponseCallbackData,
  type ChannelType,
} from "discord-api-types/v10";
import type {
  TestAttachment,
  TestChannel,
  TestFields,
  TestRole,
  TestSender,
  TestUser,
  TestValue,
  TestValues,
} from "../test-bot.js";
import type { TestServer } from "./test-server.js";
import { isObject, isPrimitive } from "./values.js";

interface Limits {
  readonly min?: number;
  readonly max?: number;
}

/** What an option or a component lets someone enter. */
interface Input extends Limits {
  readonly kind: keyof typeof examples;
  /** The only values to pick from. */
  readonly choices?: readonly (string | number)[];
  readonly channelTypes?: readonly ChannelType[];
}

/** The settings of a command's option that matter here. */
export interface OptionSettings {
  readonly type: ApplicationCommandOptionType;
  readonly name: string;
  readonly required?: boolean;
  readonly autocomplete?: boolean;
  readonly choices?: readonly { readonly value: string | number }[];
  readonly min_length?: number;
  readonly max_length?: number;
  readonly min_value?: number;
  readonly max_value?: number;
  readonly channel_types?: readonly ChannelType[];
}

/** The settings of a select menu, or of anything in a modal, that matter here. */
export interface ComponentSettings {
  readonly type: ComponentType;
  readonly custom_id: string;
  readonly required?: boolean;
  readonly options?: readonly { readonly value: string; readonly default?: boolean }[];
  readonly min_length?: number;
  readonly max_length?: number;
  readonly min_values?: number;
  readonly max_values?: number;
  readonly channel_types?: readonly ChannelType[];
  /** What's filled in when a modal opens. */
  readonly value?: string;
  readonly default?: boolean | number;
}

const examples = {
  text: "text",
  integer: "a whole number",
  number: "a number",
  boolean: "true or false",
  user: 'a user, such as { username: "sam" }',
  role: 'a role, such as { name: "Mods" }',
  channel: 'a channel, such as { name: "general" }',
  mentionable: 'a user or a role, such as { username: "sam" } or { name: "Mods" }',
  attachment: 'a file, such as { filename: "cat.png" }',
};

const optionKinds: { readonly [Type in ApplicationCommandOptionType]?: Input["kind"] } = {
  [ApplicationCommandOptionType.Integer]: "integer",
  [ApplicationCommandOptionType.Number]: "number",
  [ApplicationCommandOptionType.Boolean]: "boolean",
  [ApplicationCommandOptionType.User]: "user",
  [ApplicationCommandOptionType.Role]: "role",
  [ApplicationCommandOptionType.Channel]: "channel",
  [ApplicationCommandOptionType.Mentionable]: "mentionable",
  [ApplicationCommandOptionType.Attachment]: "attachment",
};

const componentKinds: { readonly [Type in ComponentType]?: Input["kind"] } = {
  [ComponentType.Checkbox]: "boolean",
  [ComponentType.ColorPicker]: "integer",
  [ComponentType.UserSelect]: "user",
  [ComponentType.RoleSelect]: "role",
  [ComponentType.ChannelSelect]: "channel",
  [ComponentType.MentionableSelect]: "mentionable",
  [ComponentType.FileUpload]: "attachment",
};

/** The components that send one `value`. The others send `values`. */
const single = new Set([
  ComponentType.TextInput,
  ComponentType.RadioGroup,
  ComponentType.Checkbox,
  ComponentType.ColorPicker,
]);

/** Turns what a test enters into what Discord sends. Throws if Discord wouldn't accept it. */
export function createInput(server: TestServer, { dm = false }: TestSender) {
  const resolved: APIInteractionDataResolved = {};

  /** Adds what Discord sends along for an ID, and returns the ID. */
  function resolve({ kind, channelTypes: [type] = [] }: Input, value: object): string {
    if (kind === "mentionable") return resolve({ kind: "name" in value ? "role" : "user" }, value);
    if (kind === "user") return user(value);
    if (kind === "role") return add("roles", server.role(value as TestRole));
    if (kind === "channel")
      return add("channels", server.channel({ type, ...value } as TestChannel));
    return add("attachments", server.attachment(value as TestAttachment));
  }

  function add<Kind extends keyof APIInteractionDataResolved>(
    kind: Kind,
    entry: NonNullable<APIInteractionDataResolved[Kind]>[string] & { id: string },
  ) {
    resolved[kind] = { ...resolved[kind], [entry.id]: entry };
    return entry.id;
  }

  function user(value: TestUser) {
    const id = add("users", server.user(value));
    if (!dm) resolved.members = { ...resolved.members, [id]: server.member(value) };
    return id;
  }

  function enter(name: string, input: Input, value: TestValue) {
    if (!fits(input, value))
      throw new Error(`"${name}" takes ${describe(input)}, not ${JSON.stringify(value)}`);
    return isObject(value) ? resolve(input, value) : value;
  }

  /** Fills in a command's options. */
  function fill(settings: readonly OptionSettings[], values: TestValues) {
    for (const name of Object.keys(values)) findNamed("option", name, settings);
    return settings.flatMap((option) => {
      const { type, name, required } = option;
      const value = values[name];
      if (value !== undefined)
        return { type, name, value: enter(name, optionInput(option), value) };
      if (required) throw new Error(`Fill in "${name}"`);
      return [];
    });
  }

  /** Types the last option. Discord only checks the options when the command is sent. */
  function type(settings: readonly OptionSettings[], values: TestValues) {
    const last = Object.keys(values).at(-1);
    return Object.entries(values).flatMap(([name, value]) => {
      const option = findNamed("option", name, settings);
      if (value === undefined) return [];
      const focused = name === last;
      if (focused && !option.autocomplete) throw new Error(`"${name}" has no autocomplete`);
      const isNumber = isPrimitive(value, "number");
      const sent = isObject(value) ? resolve(optionInput(option), value) : value;
      return { type: option.type, name, focused, value: isNumber ? String(value) : sent };
    });
  }

  /** Picks values in a select menu, or fills in a component of a modal. */
  function pick(name: string, component: ComponentSettings, values: readonly TestValue[]) {
    const { required = true, min_values: min = 1, max_values: max = 1 } = component;
    const given = values.filter((value) => value !== "");
    if (!given.length) {
      if (required && min > 0) throw new Error(`Fill in "${name}"`);
      return [];
    }
    if (!within(given.length, { min, max }))
      throw new Error(`"${name}" takes ${range({ min, max })} values, not ${given.length}`);
    return given.map((value) => enter(name, componentInput(component), value));
  }

  /** Fills in a modal. */
  function complete({ components }: APIModalInteractionResponseCallbackData, values: TestFields) {
    const fields = components.flatMap((label) => {
      if (label.type !== ComponentType.Label) return [];
      const component: ComponentSettings = label.component;
      return [{ name: component.custom_id, component }];
    });
    for (const name of Object.keys(values)) findNamed("field", name, fields);
    return fields.map(({ name, component }) => {
      const { type } = component;
      const { [name]: value = initial(component) } = values;
      const entered = pick(name, component, [value].flat());
      const empty = type === ComponentType.TextInput ? "" : null;
      const answer = single.has(type) ? { value: entered[0] ?? empty } : { values: entered };
      return { type: ComponentType.Label, component: { type, custom_id: name, ...answer } };
    });
  }

  return { resolved, resolve, fill, type, pick, complete };
}

/** Finds what a test named, or explains what there is instead. */
export function findNamed<Entry extends { readonly name: string }>(
  kind: string,
  name: string,
  entries: readonly Entry[],
): Entry {
  const found = entries.find((entry) => entry.name === name);
  if (found) return found;
  const names = entries.map((entry) => entry.name);
  const only = names.length ? `, only ${list(names)}` : "";
  throw new Error(`There is no "${name}" ${kind}${only}`);
}

const optionInput = (option: OptionSettings): Input => ({
  kind: optionKinds[option.type] ?? "text",
  choices: option.choices?.map(({ value }) => value),
  min: option.min_length ?? option.min_value,
  max: option.max_length ?? option.max_value,
  channelTypes: option.channel_types,
});

const componentInput = (component: ComponentSettings): Input => ({
  kind: componentKinds[component.type] ?? "text",
  choices: component.options?.map(({ value }) => value),
  min: component.min_length,
  max: component.max_length,
  channelTypes: component.channel_types,
});

/** What a modal's component contains before anyone changes it. */
function initial({ type, options = [], value, default: preset }: ComponentSettings) {
  const unchecked = type === ComponentType.Checkbox ? false : undefined;
  const picked = options.filter((option) => option.default).map((option) => option.value);
  return value ?? preset ?? unchecked ?? picked;
}

function fits({ kind, choices, ...limits }: Input, value: TestValue) {
  if (choices) return choices.some((choice) => choice === value);
  switch (kind) {
    case "text":
      return isPrimitive(value, "string") && within(value.length, limits);
    case "integer":
      return Number.isInteger(value) && within(Number(value), limits);
    case "number":
      return isPrimitive(value, "number") && within(value, limits);
    case "boolean":
      return isPrimitive(value, "boolean");
    default:
      return isObject(value);
  }
}

function describe({ kind, choices, ...limits }: Input) {
  if (choices) return list(choices, "disjunction");
  const size = range(limits);
  const unit = kind === "text" ? " characters" : "";
  return size ? `${examples[kind]}, ${size}${unit}` : examples[kind];
}

const within = (size: number, { min = -Infinity, max = Infinity }: Limits) =>
  size >= min && size <= max;

function range({ min, max }: Limits) {
  if (min === undefined) return max === undefined ? "" : `up to ${max}`;
  if (max === undefined) return `at least ${min}`;
  return min === max ? String(min) : `${min} to ${max}`;
}

function list(values: readonly (string | number)[], type?: Intl.ListFormatType) {
  return new Intl.ListFormat("en", { type }).format(values.map((value) => JSON.stringify(value)));
}
