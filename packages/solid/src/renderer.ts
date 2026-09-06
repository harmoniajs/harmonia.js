import { createContext, createRenderEffect, createRoot, useContext } from "solid-js";
import { createRenderer } from "solid-js/universal";
import type { JSX as SolidJSX } from "solid-js";

export interface RenderNode {
  kind: string;
  text: string;
  props: Map<string, unknown>;
  children: RenderNode[];
  parent?: RenderNode;
  changed: () => void;
}

export type Element = RenderNode | SolidJSX.Element | readonly Element[] | (() => Element);
export const Changes = createContext<() => void>(() => {});

export function node(kind: string): RenderNode {
  return { kind, text: "", props: new Map(), children: [], changed: useContext(Changes) };
}

function remove(parent: RenderNode, child: RenderNode): void {
  const index = parent.children.indexOf(child);
  if (index < 0) return;
  parent.children.splice(index, 1);
  child.parent = undefined;
  parent.changed();
}

const renderer = createRenderer<RenderNode>({
  createElement: node,
  createTextNode(text) {
    return { ...node("string"), text: String(text) };
  },
  replaceText(target, text) {
    target.text = String(text);
    target.changed();
  },
  isTextNode: (target) => target.kind === "string",
  setProperty(target, name, value) {
    target.props.set(name, value);
    target.changed();
  },
  insertNode(parent, child, anchor) {
    if (child === anchor) return;
    if (child.parent) remove(child.parent, child);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, child);
    child.parent = parent;
    parent.changed();
  },
  removeNode: remove,
  getParentNode: (target) => target.parent,
  getFirstChild: (target) => target.children[0],
  getNextSibling(target) {
    const siblings = target.parent?.children;
    return siblings?.[siblings.indexOf(target) + 1];
  },
});

export const {
  effect,
  memo,
  createComponent,
  createElement,
  createTextNode,
  insertNode,
  insert,
  spread,
  setProp,
  mergeProps,
  use,
} = renderer;

export function component<Props extends { children?: Element }>(kind: string) {
  return (props: Props): RenderNode => {
    const target = node(kind);
    renderer.spread(target, props);
    return target;
  };
}

export function createTree(factory: () => Element, changed: () => void = () => {}) {
  let reactive = false;
  createRoot((dispose) => {
    createRenderEffect(() => {
      reactive = true;
    });
    dispose();
  });
  if (!reactive)
    throw new Error("Use Solid's reactive build: start Node/Bun with --conditions=browser");
  const root = node("root");
  root.changed = changed;
  let dispose = () => {};
  try {
    createRoot((cleanup) => {
      dispose = cleanup;
      createComponent(Changes.Provider, {
        value: changed,
        get children() {
          renderer.insert(root, factory);
          return root;
        },
      });
    });
    return { root, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
