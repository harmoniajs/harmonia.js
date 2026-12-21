import { row } from "harmonia.js/ui";
import type { Element } from "solid-js";
import { build, describe, fail, isControl, visible, Node, type Scope, type Wire } from "./node.js";

type Behavior = Pick<Node, "component" | "markdown" | "block" | "message" | "option" | "media">;

/** Resolve JSX children once per component so local signals survive message edits. */
export function element<Props extends object>(
  kind: string,
  props: Props & { children?: Element },
  behavior: Behavior = {},
): Node {
  const content = "children" in props ? () => props.children : undefined;
  return Object.assign(new Node(kind, content), behavior);
}

/** The Markdown of a node's children: text and formatting components. */
export function markdown(node: Node): string {
  return join(visible(node));
}

/**
 * A node's children as Discord components. Runs of text and formatting become Markdown strings,
 * which the `ui` helpers turn into text displays.
 */
export function blocks<Accepted extends Wire>(
  node: Node,
  scope: Scope,
  accepts: (wire: Wire) => wire is Accepted,
): (string | Accepted)[] {
  const result: (string | Accepted)[] = [];
  let run: Node[] = [];
  const close = () => {
    const content = join(run);
    if (content.trim()) result.push(content);
    run = [];
  };
  for (const child of visible(node)) {
    if (child.kind === "#text" || child.markdown) {
      run.push(child);
      continue;
    }
    close();
    const component = build(child, scope);
    const wire = isControl(component) ? row(component) : component;
    if (!accepts(wire)) fail(child, `${child.kind} can't go inside ${node.kind}`);
    result.push(wire);
  }
  close();
  return result;
}

function join(nodes: readonly Node[]): string {
  let output = "";
  let previousBlock = false;
  for (const child of nodes) {
    const content = inline(child);
    if (!content) continue;
    if (
      (child.block || previousBlock) &&
      output &&
      !output.endsWith("\n") &&
      !content.startsWith("\n")
    )
      output += "\n";
    output += content;
    previousBlock = child.block === true;
  }
  return output;
}

function inline(node: Node): string {
  if (node.kind === "#text") return node.text;
  if (!node.markdown) return fail(node, `${describe(node)} can't go inside text`);
  return node.markdown(node);
}
