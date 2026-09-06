import { fail, prop, raw, required, url, visibleChildren, type MessageNode } from "./ui-node.js";

const marks = new Map([
  ["Bold", "**"],
  ["Italic", "*"],
  ["Underline", "__"],
  ["Strikethrough", "~~"],
  ["Spoiler", "||"],
]);
const blocks = new Set(["Heading", "Quote", "List", "CodeBlock"]);
const formats = new Map([
  ["shortTime", "t"],
  ["longTime", "T"],
  ["shortDate", "d"],
  ["longDate", "D"],
  ["shortDateTime", "f"],
  ["longDateTime", "F"],
  ["relative", "R"],
]);

function snowflake(node: MessageNode): string {
  const id = required(node, "id");
  if (!/^\d{1,22}$/.test(id)) fail(node, "id must be a Discord snowflake");
  return id;
}
function fence(value: string, minimum: number): string {
  const longest = Math.max(0, ...(value.match(/`+/g) ?? []).map((match) => match.length));
  return "`".repeat(Math.max(minimum, longest + 1));
}

export function textChildren(node: MessageNode): string {
  let output = "";
  let previousBlock = false;
  for (const child of node.children) {
    const content = textNode(child);
    if (!content) continue;
    if (
      (blocks.has(child.kind) || previousBlock) &&
      output &&
      !output.endsWith("\n") &&
      !content.startsWith("\n")
    )
      output += "\n";
    output += content;
    previousBlock = blocks.has(child.kind);
  }
  return output;
}

function textNode(node: MessageNode): string {
  if (node.kind === "string") return node.text;
  const mark = marks.get(node.kind);
  if (mark) {
    if (node.children.some((child) => blocks.has(child.kind)))
      fail(node, "inline formatting cannot contain block formatting");
    return `${mark}${textChildren(node)}${mark}`;
  }
  const handler = formatting.get(node.kind);
  if (!handler) fail(node, "expected text or a formatting helper");
  return handler(node);
}

const formatting = new Map<string, (node: MessageNode) => string>([
  ["Br", () => "\n"],
  ["Literal", (node) => raw(node).replace(/([\\`*_{}[\]()<>#+\-.!|~>])/g, "\\$1")],
  [
    "Code",
    (node) => {
      const content = raw(node);
      if (content.includes("\n")) fail(node, "use CodeBlock for multiline code");
      const ticks = fence(content, 1);
      const pad = content.startsWith("`") || content.endsWith("`") ? " " : "";
      return `${ticks}${pad}${content}${pad}${ticks}`;
    },
  ],
  [
    "CodeBlock",
    (node) => {
      const content = raw(node);
      const ticks = fence(content, 3);
      const language = prop(node, "language", "");
      if (!/^[\w+-]*$/.test(language)) fail(node, "invalid code language");
      return `${ticks}${language}\n${content}\n${ticks}`;
    },
  ],
  [
    "Link",
    (node) =>
      `[${textChildren(node).replace(/([[\]])/g, "\\$1")}](${url(node, "href").replace(/\(/g, "%28").replace(/\)/g, "%29")})`,
  ],
  [
    "Heading",
    (node) => {
      const level = prop(node, "level", 1);
      if (![1, 2, 3].includes(level)) fail(node, "heading level must be 1–3");
      return `${"#".repeat(level)} ${textChildren(node)}`;
    },
  ],
  [
    "Quote",
    (node) =>
      textChildren(node)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n"),
  ],
  [
    "List",
    (node) =>
      visibleChildren(node)
        .map((child, index) => {
          if (child.kind !== "ListItem") fail(child, "List accepts ListItem children");
          const prefix = prop(node, "ordered", false) ? `${index + 1}. ` : "- ";
          return prefix + textChildren(child).replace(/\n/g, `\n${" ".repeat(prefix.length)}`);
        })
        .join("\n"),
  ],
  ["UserMention", (node) => `<@${snowflake(node)}>`],
  ["RoleMention", (node) => `<@&${snowflake(node)}>`],
  ["ChannelMention", (node) => `<#${snowflake(node)}>`],
  [
    "Emoji",
    (node) => {
      const name = required(node, "name");
      if (!node.props.has("id")) return name;
      if (!/^\w+$/.test(name)) fail(node, "invalid custom emoji name");
      return `<${prop(node, "animated", false) ? "a" : ""}:${name}:${snowflake(node)}>`;
    },
  ],
  [
    "Timestamp",
    (node) => {
      const value = node.props.get("value");
      const seconds = value instanceof Date ? Math.floor(value.getTime() / 1000) : value;
      // eslint-disable-next-line anti-slop/no-runtime-typeof -- Timestamps require integer Unix seconds after Date conversion.
      if (typeof seconds !== "number" || !Number.isSafeInteger(seconds))
        fail(node, "value must be a valid Date or Unix seconds");
      const format = formats.get(prop(node, "format", "shortDateTime"));
      if (!format) fail(node, "invalid timestamp format");
      return `<t:${seconds}:${format}>`;
    },
  ],
]);
