import { createFieldFactory, type FieldDescriptor, type FieldFactory } from "./field-descriptor.js";
import type { HttpOptionValues } from "./http-options.js";

/** A modal's fields by handler key. */
export type HttpFieldMap = Record<string, FieldDescriptor<any, HttpOptionValues>>;

/**
 * Defines a modal's fields. They're required unless you call `.optional()`. Users, roles, channels
 * and files are Discord's payloads.
 *
 * @example
 * ```ts
 * fields: {
 *   player: field.user("Who?"),
 *   reason: field.select("Why?", { options: ["Spam", "Cheating"] }),
 *   details: field.paragraph("What happened?").optional(),
 * }
 * ```
 */
export const field: FieldFactory<HttpOptionValues> = createFieldFactory();
