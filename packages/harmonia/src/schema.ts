import type { StandardSchemaV1 } from "@standard-schema/spec";

import { isObject, isPrimitive } from "./internal/values.js";

export type SchemaInput<Schema extends StandardSchemaV1> = StandardSchemaV1.InferInput<Schema>;
export type SchemaOutput<Schema extends StandardSchemaV1> = StandardSchemaV1.InferOutput<Schema>;
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export async function parseSchema<Schema extends StandardSchemaV1>(
  schema: Schema,
  cause: unknown,
): Promise<SchemaOutput<Schema>> {
  const result = await schema["~standard"].validate(cause);
  if (result.issues) {
    const message = result.issues.map(formatIssue).join("; ");
    throw new Error(`Schema validation failed: ${message}`);
  }

  // SAFETY: Standard Schema success results carry the output type declared by this exact schema.
  return result.value as SchemaOutput<Schema>;
}

export function jsonRoundTrip(cause: unknown): JsonValue {
  const serialized = JSON.stringify(cause);
  if (serialized === undefined) {
    throw new Error("Component state must be JSON serializable");
  }

  const parsed: unknown = JSON.parse(serialized);
  if (!isJsonValue(parsed)) {
    throw new Error("Component state must contain only JSON values");
  }
  return parsed;
}

function formatIssue(issue: StandardSchemaV1.Issue): string {
  if (!issue.path?.length) return issue.message;

  const path = issue.path
    .map((part) => (isPathSegment(part) ? part.key : part))
    .map(String)
    .join(".");
  return `${path}: ${issue.message}`;
}

function isPathSegment(
  part: PropertyKey | StandardSchemaV1.PathSegment,
): part is StandardSchemaV1.PathSegment {
  return isObject(part);
}

export function isJsonValue(cause: unknown): cause is JsonValue {
  if (cause === null) return true;
  if (isPrimitive(cause, "string")) return true;
  if (isPrimitive(cause, "number")) return true;
  if (isPrimitive(cause, "boolean")) return true;
  if (Array.isArray(cause)) return cause.every(isJsonValue);
  if (!isObject(cause)) return false;
  return Object.values(cause).every(isJsonValue);
}

export type { StandardSchemaV1 } from "@standard-schema/spec";
