import type {
  ComponentConsume,
  ComponentLifetime,
  ComponentOwnership,
  ComponentState,
} from "../component-settings.js";
import { milliseconds } from "../duration.js";
import {
  isJsonValue,
  jsonRoundTrip,
  parseSchema,
  type JsonValue,
  type SchemaOutput,
  type StandardSchemaV1,
} from "../schema.js";
import type { ViewRefusal } from "../integrations.js";
import type { LoggerFactory } from "../logger.js";
import type { StateStore } from "../store.js";
import { isObject, isPrimitive, toError } from "./values.js";

interface Definition<Schema extends StandardSchemaV1 | undefined> {
  id: string;
  state?: Schema;
  lifetime?: ComponentLifetime;
  consume?: ComponentConsume;
}

/** A component as the app has it now. */
interface Registered {
  readonly definition: Definition<StandardSchemaV1 | undefined>;
  readonly module?: { readonly name?: string };
}

interface LoadOptions<Entry> {
  readonly components: ReadonlyMap<string, Entry>;
  readonly store: StateStore;
  readonly logger: LoggerFactory;
  readonly interactionId: string;
  readonly userId?: string;
}

interface ComponentInstance extends ComponentOwnership {
  definitionId: string;
  state?: JsonValue;
}

/** Why a user can't use a component. */
export interface Refusal {
  readonly refusal: ViewRefusal;
}

export const expired: Refusal = { refusal: "expired" };
const notYours: Refusal = { refusal: "notYours" };

/** What the user reads, unless the app has its own `messages`. */
export const refusals: Readonly<Record<ViewRefusal, string>> = {
  expired: "This interaction is no longer available.",
  notYours: "This interaction belongs to someone else.",
  changed: "This message changed. Try again.",
};

export const storeKey = (token: string) => `harmonia:component:${token}`;

/** Finds the key that a component is saved under. Buttons of `pages()` end in one or two numbers. */
export function componentKey(customId: string) {
  const token = /^h:([a-f0-9]{32})(?::\d+){0,2}$/.exec(customId)?.[1];
  return token && storeKey(token);
}

/** Loads a component and its saved state, unless the user can't use it (anymore). */
export async function loadComponent<Entry extends Registered>(
  key: string,
  { components, store, logger, interactionId, userId }: LoadOptions<Entry>,
) {
  const saved = await store.get(key);
  if (!saved) return expired;
  let entry: Entry | undefined;
  try {
    const instance = parseInstance(saved);
    entry = components.get(instance.definitionId);
    if (!entry) return expired;
    if (!instance.shared && instance.ownerId !== userId) return notYours;
    const { definition } = entry;
    return {
      ...entry,
      shared: instance.shared,
      state: await parseState(`Component ${definition.id}`, definition.state, instance.state),
      /** Uses it up if it works once. Returns whether it was still there. */
      claim: async () => definition.consume !== "once" || (await store.take(key)) !== null,
    };
  } catch (cause) {
    // The state stays saved, so that undoing the change makes the component work again.
    const handler = entry?.definition.id;
    const log = logger(entry?.module?.name ?? handler ?? "harmonia");
    log.error({ error: toError(cause), handler, interactionId }, "saved state doesn't fit");
    return expired;
  }
}

function parseInstance(serialized: string): ComponentInstance {
  const data = JSON.parse(serialized);
  if (!isObject(data) || !("definitionId" in data && isPrimitive(data.definitionId, "string")))
    throw new Error("Malformed component instance");
  if (!("shared" in data && isPrimitive(data.shared, "boolean")))
    throw new Error("Malformed component ownership");
  const ownerId = "ownerId" in data ? data.ownerId : undefined;
  if (ownerId !== undefined && !isPrimitive(ownerId, "string"))
    throw new Error("Malformed component owner");
  if (!data.shared && !ownerId) throw new Error("Missing component owner");
  const state = "state" in data ? data.state : undefined;
  if (state !== undefined && !isJsonValue(state)) throw new Error("Malformed component state");
  return { definitionId: data.definitionId, shared: data.shared, ownerId, state };
}

/** Saves a component and returns its custom ID. */
export async function mintComponent(...args: Parameters<typeof createComponent>) {
  const { token } = await createComponent(...args);
  return `h:${token}`;
}

/** Saves a component. Returns its token, and the state as a handler will receive it. */
export async function createComponent(
  store: StateStore,
  definition: Definition<StandardSchemaV1 | undefined>,
  input: unknown,
  ownership: ComponentOwnership,
) {
  if (!ownership.shared && !ownership.ownerId)
    throw new Error("A private component requires an owner");
  const saved = input === undefined ? undefined : jsonRoundTrip(input);
  const state = await parseState(`Component ${definition.id}`, definition.state, saved);
  const token = crypto.randomUUID().replaceAll("-", "");
  const instance: ComponentInstance = { definitionId: definition.id, ...ownership, state: saved };
  await store.set(storeKey(token), JSON.stringify(instance), lifetimeOf(definition));
  return { token, state };
}

/** How long a component stays saved, in milliseconds. */
export function lifetimeOf({ lifetime = "24h" }: { readonly lifetime?: ComponentLifetime }) {
  return lifetime === null ? null : milliseconds(lifetime);
}

/**
 * Validates saved state.
 *
 * @param name - What it belongs to, such as `Component approve`.
 */
export async function parseState<Schema extends StandardSchemaV1 | undefined>(
  name: string,
  schema: Schema,
  state: JsonValue | undefined,
): Promise<ComponentState<Schema>> {
  if (schema) {
    if (state === undefined) throw new Error(`${name} is missing state`);
    return (await parseSchema(schema, state)) as ComponentState<Schema>;
  }
  if (state !== undefined) throw new Error(`${name} does not accept state`);
  return undefined as ComponentState<Schema>;
}

export async function parseSelectValues<Schema extends StandardSchemaV1>(
  schema: Schema,
  values: readonly string[],
): Promise<SchemaOutput<Schema>[]> {
  return Promise.all(values.map((value) => parseSchema(schema, value)));
}
