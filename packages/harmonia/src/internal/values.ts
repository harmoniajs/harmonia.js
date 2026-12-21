export interface PrimitiveByKind {
  string: string;
  number: number;
  boolean: boolean;
}

export function isPrimitive<Kind extends keyof PrimitiveByKind>(
  cause: unknown,
  kind: Kind,
): cause is PrimitiveByKind[Kind] {
  switch (kind) {
    case "string":
      return String(cause) === cause;
    case "number":
      return Number.isFinite(cause);
    case "boolean":
      return cause === true || cause === false;
  }
}

export function isObject(cause: unknown): cause is object {
  return cause !== null && Object(cause) === cause;
}

export function toError(cause: unknown): Error {
  if (cause instanceof Error) return cause;
  return new Error(isObject(cause) ? "A non-Error object was thrown" : String(cause), { cause });
}

export function hasProperty<Key extends PropertyKey, Value>(
  cause: unknown,
  key: Key,
  validate: (cause: unknown) => cause is Value,
): cause is { [Property in Key]: Value } {
  return isObject(cause) && key in cause && validate(Object(cause)[key]);
}
