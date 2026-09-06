import { renderMessage, type MessageAction } from "harmonia.js";
import { createTree, type Element, type RenderNode } from "./renderer.js";
import type { ActionHandler } from "./components.js";

export interface RenderAction extends Omit<MessageAction, "name"> {
  handler: ActionHandler;
}
export interface SerializeOptions {
  customId?: (action: string) => string;
  actions?: Map<string, RenderAction>;
}

export function serialize(root: RenderNode, options: SerializeOptions = {}) {
  const registered = new Map<string, RenderAction>();
  const payload = renderMessage(root, {
    action(node, action) {
      if (!options.customId) throw new Error("Interactive controls require a mounted view");
      const handler = node.props.get(node.kind === "Button" ? "onClick" : "onChange");
      // eslint-disable-next-line anti-slop/no-runtime-typeof -- The renderer's callback boundary accepts only callable handlers.
      if (typeof handler !== "function")
        throw new Error(`Action ${action.name} requires a handler`);
      registered.set(action.name, {
        ...action,
        handler: (context) => handler(context),
      });
      return options.customId(action.name);
    },
  });
  for (const [name, action] of registered) options.actions?.set(name, action);
  return payload;
}

export function render(factory: () => Element) {
  const tree = createTree(factory);
  try {
    return serialize(tree.root);
  } finally {
    tree.dispose();
  }
}
