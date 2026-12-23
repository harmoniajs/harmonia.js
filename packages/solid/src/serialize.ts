import type { ViewMessage } from "harmonia.js/integrations";
import { message } from "harmonia.js/ui";
import { createRoot, flush, type Element } from "solid-js";
import { blocks } from "./element.js";
import { fail, isMessageChild, RenderError, visible, Node, type Scope } from "./node.js";

/** A rendered message, ready to send. */
export type MessagePayload = ViewMessage;

export function serialize(root: Node, scope: Scope): MessagePayload {
  const top = visible(root);
  const wrapper = top.length === 1 && top[0]?.kind === "Message" ? top[0] : undefined;
  const nested = top.find((node) => node.kind === "Message");
  if (!wrapper && nested) fail(nested, "Message must be the only top-level element");
  const source = wrapper ?? root;
  let payload;
  try {
    payload = message(...blocks(source, scope, isMessageChild));
  } catch (error) {
    if (error instanceof RenderError) throw error;
    return fail(source, error instanceof Error ? error.message : String(error));
  }
  const allowedMentions = wrapper?.message?.allowedMentions ?? { parse: [] };
  if (
    wrapper &&
    allowedMentions.parse?.some((kind) => !["users", "roles", "everyone"].includes(kind))
  )
    fail(wrapper, "invalid allowedMentions.parse");
  return {
    ...payload,
    allowedMentions,
    files: wrapper?.message?.files,
  };
}

/** A scope for messages without controls. */
const staticScope: Scope = {
  action(node) {
    return fail(node, "controls need a view: return view(() => ...) instead");
  },
};

/**
 * Renders a message once. It can't have interactive controls, only link buttons.
 *
 * @param factory - Renders the message.
 * @returns The message, for a handler to return.
 * @throws Error if the message breaks one of Discord's limits.
 *
 * @example
 * ```tsx
 * return render(() => <Text>Hello, <Bold>{name}</Bold>!</Text>);
 * ```
 */
export function render(factory: () => Element): MessagePayload {
  return createRoot((dispose) => {
    try {
      const root = new Node("root", factory);
      root.children();
      flush();
      return serialize(root, staticScope);
    } finally {
      dispose();
    }
  });
}
