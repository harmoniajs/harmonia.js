import { isDeepStrictEqual } from "node:util";
import type { StandardSchemaV1, StateStore } from "harmonia.js";

export interface Target {
  channelId: string;
  messageId: string;
}

export interface SavedView extends Target {
  definition: string;
  version: number;
  owner: string | null;
  state: object;
  revision: number;
  layout: string;
  pending: boolean;
  idleAt: number | null;
  expiresAt: number;
}

export function storeKey(id: string): string {
  return `harmonia:view:2:${id}`;
}

export async function save(store: StateStore, id: string, record: SavedView): Promise<SavedView> {
  const lifetime = record.expiresAt - Date.now();
  if (lifetime <= 0) throw new Error("View expired");
  await store.set(storeKey(id), JSON.stringify(record), lifetime);
  return record;
}

function id(value: string): string {
  if (String(value) !== value || !/^[\w:-]{1,100}$/.test(value))
    throw new TypeError("Invalid saved ID");
  return value;
}

function integer(value: number, min = 0): number {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError("Invalid saved number");
  return value;
}

export function readRecord(encoded: string): SavedView | undefined {
  try {
    const data = JSON.parse(encoded);
    if (data.pending !== true && data.pending !== false) return;
    if (!isJsonObject(data.state)) return;
    return {
      definition: id(data.definition),
      version: integer(data.version, 1),
      owner: data.owner === null ? null : id(data.owner),
      channelId: id(data.channelId),
      messageId: id(data.messageId),
      state: data.state,
      revision: integer(data.revision),
      layout: id(data.layout),
      pending: data.pending,
      idleAt: data.idleAt === null ? null : integer(data.idleAt),
      expiresAt: integer(data.expiresAt),
    };
  } catch {
    return undefined;
  }
}

function isJsonObject(cause: unknown): cause is object {
  return cause !== null && cause instanceof Object && !Array.isArray(cause);
}

export async function validateState<State extends object>(
  schema: StandardSchemaV1<State, State>,
  input: State,
): Promise<State> {
  const value = JSON.parse(JSON.stringify(input));
  if (!isJsonObject(value) || !isDeepStrictEqual(input, value))
    throw new TypeError("Durable state must be a JSON object");
  const result = await schema["~standard"].validate(value);
  if (result.issues) throw new TypeError(result.issues.map((issue) => issue.message).join("; "));
  if (!isDeepStrictEqual(input, result.value))
    throw new TypeError("Durable state must round-trip through its schema without changes");
  return result.value;
}
