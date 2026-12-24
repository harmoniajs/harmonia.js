import type { StandardSchemaV1, ViewTarget } from "harmonia.js/integrations";

export interface SavedView {
  definition: string;
  version: number;
  owner: string | null;
  /** Null until Discord confirms the message, or someone uses it. */
  target: ViewTarget | null;
  state: object;
  revision: number;
  /** Identifies the controls that `revision` rendered. */
  layout: string;
  /** When it last changed after it was sent, or 0. */
  changedAt: number;
  idleAt: number | null;
  /** Null if it never expires. */
  expiresAt: number | null;
}

export function storeKey(id: string): string {
  return `harmonia:view:2:${id}`;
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
    if (!isPlainObject(data.state)) return;
    return {
      definition: id(data.definition),
      version: integer(data.version, 1),
      owner: data.owner === null ? null : id(data.owner),
      target:
        data.target === null
          ? null
          : {
              channelId: id(data.target.channelId),
              messageId: id(data.target.messageId),
            },
      state: data.state,
      revision: integer(data.revision),
      layout: id(data.layout),
      changedAt: integer(data.changedAt ?? 0),
      idleAt: data.idleAt === null ? null : integer(data.idleAt),
      expiresAt: data.expiresAt === null ? null : integer(data.expiresAt),
    };
  } catch {
    return undefined;
  }
}

function isPlainObject(cause: unknown): cause is object {
  return cause instanceof Object && !Array.isArray(cause);
}

/** JSON with sorted keys, because schemas can return them in their own order. */
function canonical(cause: unknown): string {
  return JSON.stringify(cause, (_, value) =>
    isPlainObject(value) ? Object.fromEntries(Object.entries(value).sort()) : value,
  );
}

/** Checks that saving and restoring `input` gives the same state. */
export async function validateState<State extends object>(
  schema: StandardSchemaV1<State, State>,
  input: State,
): Promise<State> {
  const value = JSON.parse(JSON.stringify(input));
  if (!isPlainObject(value)) throw new TypeError("Durable state must be a JSON object");
  const result = await schema["~standard"].validate(value);
  if (result.issues) throw new TypeError(result.issues.map((issue) => issue.message).join("; "));
  if (canonical(result.value) !== canonical(value))
    throw new TypeError("Durable state must pass through its schema without changes");
  return result.value;
}
