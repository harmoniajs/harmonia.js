import type {
  ComponentConsume,
  ComponentLifetime,
  ComponentOwnership,
  ComponentState,
} from "../component-settings.js";
import {
  isJsonValue,
  jsonRoundTrip,
  parseSchema,
  type JsonValue,
  type SchemaOutput,
  type StandardSchemaV1,
} from "../schema.js";
import type { LoggerFactory } from "../logger.js";
import { assertLifetime, type StateStore } from "../store.js";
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

/** Why a user can't use a component, as they'll read it. */
export interface Refusal {
  readonly refusal: string;
}

export const gone: Refusal = { refusal: "This interaction is no longer available." };
const notYours: Refusal = { refusal: "This interaction belongs to someone else." };

export function componentKey(customId: string) {
  const token = /^h:([a-f0-9]{32})$/.exec(customId)?.[1];
  return token && `harmonia:component:${token}`;
}

/** Loads a component and its saved state, unless the user can't use it (anymore). */
export async function loadComponent<Entry extends Registered>(
  key: string,
  { components, store, logger, interactionId, userId }: LoadOptions<Entry>,
) {
  const saved = await store.get(key);
  if (!saved) return gone;
  let entry: Entry | undefined;
  try {
    const instance = parseInstance(saved);
    entry = components.get(instance.definitionId);
    if (!entry) return gone;
    if (!instance.shared && instance.ownerId !== userId) return notYours;
    const { definition } = entry;
    return {
      ...entry,
      state: await parseComponentState(definition, instance.state),
      /** Uses it up if it works once. Returns whether it was still there. */
      claim: async () => definition.consume !== "once" || (await store.take(key)) !== null,
    };
  } catch (cause) {
    // The state stays saved, so that undoing the change makes the component work again.
    const handler = entry?.definition.id;
    const log = logger(entry?.module?.name ?? handler ?? "harmonia");
    log.error({ error: toError(cause), handler, interactionId }, "saved state doesn't fit");
    return gone;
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

export async function mintComponent<Input>(
  store: StateStore,
  definition: Definition<StandardSchemaV1>,
  input: Input,
  ownership: ComponentOwnership,
) {
  if (!ownership.shared && !ownership.ownerId)
    throw new Error("A private component requires an owner");
  const state = input === undefined ? undefined : jsonRoundTrip(input);
  await parseComponentState(definition, state);
  const token = crypto.randomUUID().replaceAll("-", "");
  const instance: ComponentInstance = { definitionId: definition.id, ...ownership, state };
  await store.set(
    `harmonia:component:${token}`,
    JSON.stringify(instance),
    lifetimeMs(definition.lifetime),
  );
  return `h:${token}`;
}

function lifetimeMs(lifetime: ComponentLifetime | undefined): number | null {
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

async function parseComponentState<Schema extends StandardSchemaV1 | undefined>(
  definition: Definition<Schema>,
  state: JsonValue | undefined,
): Promise<ComponentState<Schema>> {
  if (definition.state) {
    if (state === undefined) throw new Error(`Component ${definition.id} is missing state`);
    return (await parseSchema(definition.state, state)) as ComponentState<Schema>;
  }
  if (state !== undefined) throw new Error(`Component ${definition.id} does not accept state`);
  return undefined as ComponentState<Schema>;
}

export async function parseSelectValues<Schema extends StandardSchemaV1>(
  schema: Schema,
  values: readonly string[],
): Promise<SchemaOutput<Schema>[]> {
  return Promise.all(values.map((value) => parseSchema(schema, value)));
}
