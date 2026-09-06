import type { Color } from "./ui.js";
import { isPrimitive } from "./internal/values.js";

/** Framework-neutral message tree. Props are read after the framework has resolved reactivity. */
export interface MessageNode {
  readonly kind: string;
  readonly text: string;
  readonly props: ReadonlyMap<string, unknown>;
  readonly children: readonly MessageNode[];
  readonly parent?: MessageNode;
}

export class MessageRenderError extends Error {}

export function fail(node: MessageNode, message: string): never {
  const path = [];
  for (let current: MessageNode | undefined = node; current; current = current.parent)
    path.unshift(current.kind);
  throw new MessageRenderError(`${path.join(" > ")}: ${message}`);
}

export function prop(node: MessageNode, key: string, fallback: string): string;
export function prop(node: MessageNode, key: string, fallback: number): number;
export function prop(node: MessageNode, key: string, fallback: boolean): boolean;
export function prop(
  node: MessageNode,
  key: string,
  fallback: string | number | boolean,
): string | number | boolean {
  const value = node.props.get(key);
  if (value === undefined) return fallback;
  if (
    (isPrimitive(value, "string") && isPrimitive(fallback, "string")) ||
    (isPrimitive(value, "number") && isPrimitive(fallback, "number")) ||
    (isPrimitive(value, "boolean") && isPrimitive(fallback, "boolean"))
  )
    return value;
  return fail(node, `${key} has an invalid type`);
}

export function required(node: MessageNode, key: string): string {
  const value = prop(node, key, "");
  if (!value) fail(node, `${key} is required`);
  return value;
}

export function url(node: MessageNode, key: string, attachment = false): string {
  const value = required(node, key);
  if (!URL.canParse(value)) fail(node, `${key} must be a valid URL`);
  const parsed = new URL(value);
  if (
    parsed.protocol !== "http:" &&
    parsed.protocol !== "https:" &&
    !(attachment && parsed.protocol === "attachment:")
  )
    fail(node, `${key} must use HTTP${attachment ? " or attachment" : ""}`);
  return parsed.href;
}

export function visibleChildren(node: MessageNode): MessageNode[] {
  return node.children.filter((child) => child.kind !== "string" || child.text !== "");
}

export function raw(node: MessageNode): string {
  return node.children
    .map((child) => {
      if (child.kind !== "string") fail(child, "only literal text is supported here");
      return child.text;
    })
    .join("");
}

export function size(
  node: MessageNode,
  value: string,
  maximum: number,
  allowEmpty = false,
): string {
  if ((!allowEmpty && !value.length) || value.length > maximum)
    fail(node, `text must contain ${allowEmpty ? 0 : 1}–${maximum} characters`);
  return value;
}

export function color(node: MessageNode): Color | undefined {
  const value = node.props.get("accentColor");
  if (value === undefined) return undefined;
  if (isPrimitive(value, "number")) return value;
  if (isHexColor(value)) return value;
  return fail(node, "accentColor must be a number or #rrggbb");
}

function isHexColor<Value>(value: Value): value is Value & `#${string}` {
  return isPrimitive(value, "string") && /^#[0-9a-f]{6}$/i.test(value);
}
