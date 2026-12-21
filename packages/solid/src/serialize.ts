import type { InteractionReplyOptions } from "discord.js";
import type { MessageFlags, APIMessageTopLevelComponent } from "discord-api-types/v10";
import { message } from "harmonia.js/ui";
import { createRoot, flush, type Element } from "solid-js";
import { blocks } from "./element.js";
import { fail, isMessageChild, RenderError, visible, Node, type Scope } from "./node.js";

export interface MessagePayload {
  flags: MessageFlags.IsComponentsV2;
  components: APIMessageTopLevelComponent[];
  allowedMentions: NonNullable<InteractionReplyOptions["allowedMentions"]>;
  files?: InteractionReplyOptions["files"];
}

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
    return fail(node, "controls need a view: return view(() => …) instead");
  },
};

/**
 * Renders a static message and disposes its Solid root.
 *
 * @param factory - Builds the message. Use `view()` for interactive controls.
 * @returns A Components V2 reply with mentions disabled by default.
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
