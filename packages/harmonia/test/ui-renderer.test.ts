import { expect, test } from "bun:test";
import { renderMessage, type MessageNode, type MessageAction } from "../src/index.js";

function node(
  kind: string,
  props: ReadonlyMap<string, unknown> = new Map(),
  children: MessageNode[] = [],
  text = "",
): MessageNode {
  const result = { kind, props, children, text };
  return { ...result, children: children.map((child) => ({ ...child, parent: result })) };
}
const text = (value: string) => node("Text", new Map(), [node("string", new Map(), [], value)]);

test("core renders a framework-neutral tree without a Solid root", () => {
  const root = node("root", new Map(), [
    node("Message", new Map(), [
      node("Container", new Map([["accentColor", "#5865f2"]]), [text("**Hello**")]),
    ]),
  ]);
  expect(renderMessage(root)).toEqual({
    components: [
      {
        type: 17,
        components: [{ type: 10, content: "**Hello**" }],
        accent_color: 0x5865f2,
        spoiler: false,
      },
    ],
    flags: 32768,
    allowedMentions: { parse: [] },
    files: undefined,
  });
});

test("core validates select metadata before handing it to an integration", () => {
  const select = node("StringSelect", new Map([["action", "choose"]]), [
    node("Option", new Map([["value", "one"]]), [node("string", new Map(), [], "One")]),
  ]);
  const root = node("root", new Map(), [
    node("Message", new Map(), [node("Row", new Map(), [select])]),
  ]);
  const actions: MessageAction[] = [];
  renderMessage(root, {
    action(_node, action) {
      actions.push(action);
      return "opaque-id";
    },
  });
  expect(actions).toEqual([
    {
      name: "choose",
      kind: "StringSelect",
      disabled: false,
      values: ["one"],
      minValues: 1,
      maxValues: 1,
    },
  ]);
  expect(() => renderMessage(root)).toThrow("interactive controls require a mounted view");
});

test("invalid prop types and mention policies are rejected with a component path", () => {
  const root = node("root", new Map(), [
    node("Message", new Map([["allowedMentions", { parse: ["invalid"] }]]), [text("Hello")]),
  ]);
  expect(() => renderMessage(root)).toThrow("Message: invalid allowedMentions.parse");
  const invalid = node("root", new Map(), [
    node("Message", new Map(), [node("Divider", new Map([["line", "yes"]]))]),
  ]);
  expect(() => renderMessage(invalid)).toThrow("Divider: line has an invalid type");
});
