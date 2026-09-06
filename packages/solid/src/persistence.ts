import { z } from "zod";
import type { StandardSchemaV1 } from "harmonia.js";

const jsonState = z.record(z.string(), z.json());
const deadline = z.number().int().safe().nullable();
export const savedViewSchema = z
  .object({
    id: z.string().regex(/^[a-f0-9]{32}$/),
    definitionId: z.string().min(1),
    version: z.number().int().positive().safe(),
    state: jsonState,
    ownerId: z.string().min(1).optional(),
    shared: z.boolean(),
    durable: z.boolean(),
    target: z.object({ channelId: z.string().min(1), messageId: z.string().min(1) }),
    expiresAt: deadline,
    idleAt: deadline,
    revision: z.number().int().nonnegative().safe(),
    pending: z.boolean(),
  })
  .refine((record) => record.shared || record.ownerId !== undefined, {
    path: ["ownerId"],
    message: "Private views require an owner",
  });

export type SavedView = Omit<z.infer<typeof savedViewSchema>, "target" | "state"> & {
  target?: z.infer<typeof savedViewSchema>["target"];
  state: object;
};

export function parseSavedView(serialized: string): SavedView {
  return savedViewSchema.parse(JSON.parse(serialized));
}

export function clone<Value>(value: Value): Value {
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error("View state must be JSON serializable");
  // SAFETY: callers validate state with its schema before using a detached JSON copy.
  return JSON.parse(encoded) as Value;
}

export async function validateState<State extends object>(
  schema: StandardSchemaV1<State, State>,
  input: State,
): Promise<State> {
  const result = await schema["~standard"].validate(clone(input));
  if (result.issues) throw new Error(result.issues.map((issue) => issue.message).join("; "));
  const value = clone(result.value);
  jsonState.parse(value);
  const restored = await schema["~standard"].validate(value);
  if (restored.issues || JSON.stringify(restored.value) !== JSON.stringify(value)) {
    throw new Error("View state schemas must round-trip without transforming their output");
  }
  return value;
}
