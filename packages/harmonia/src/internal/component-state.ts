import {
  lifetimeMs,
  type ComponentLifetime,
  type ComponentOwnership,
  type ComponentState,
} from "../components.js";
import {
  isJsonValue,
  jsonRoundTrip,
  parseSchema,
  type JsonValue,
  type SchemaOutput,
  type StandardSchemaV1,
} from "../schema.js";
import type { StateStore } from "../store.js";
import { isObject, isPrimitive } from "./values.js";

interface Definition<Schema extends StandardSchemaV1 | undefined> {
  id: string;
  state?: Schema;
  lifetime?: ComponentLifetime;
}

export interface ComponentInstance extends ComponentOwnership {
  definitionId: string;
  state?: JsonValue;
}

export function componentKey(customId: string) {
  const token = /^h:([a-f0-9]{32})$/.exec(customId)?.[1];
  return token && `harmonia:component:${token}`;
}

export function parseInstance(serialized: string): ComponentInstance {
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

export async function parseComponentState<Schema extends StandardSchemaV1 | undefined>(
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
