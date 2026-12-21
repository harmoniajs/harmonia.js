import type { Element } from "solid-js";
import { element, markdown } from "./element.js";
import { fail, plain, url, visible, type Node } from "./node.js";

export interface ChildrenProps {
  children?: Element;
}

function wrap(mark: string) {
  return (node: Node) => {
    if (visible(node).some((child) => child.block))
      fail(node, "inline formatting can't contain block formatting");
    return `${mark}${markdown(node)}${mark}`;
  };
}

function fence(value: string, minimum: number): string {
  const longest = Math.max(0, ...(value.match(/`+/g) ?? []).map((ticks) => ticks.length));
  return "`".repeat(Math.max(minimum, longest + 1));
}

function snowflake(node: Node, id: string): string {
  if (!/^\d{1,22}$/.test(id)) fail(node, `${id} isn't a Discord ID`);
  return id;
}

/** Bold text. */
export function Bold(props: ChildrenProps): Element {
  return element("Bold", props, { markdown: wrap("**") });
}

/** Italic text. */
export function Italic(props: ChildrenProps): Element {
  return element("Italic", props, { markdown: wrap("*") });
}

/** Underlined text. */
export function Underline(props: ChildrenProps): Element {
  return element("Underline", props, { markdown: wrap("__") });
}

/** Struck-through text. */
export function Strikethrough(props: ChildrenProps): Element {
  return element("Strikethrough", props, { markdown: wrap("~~") });
}

/** Text hidden until someone clicks it. */
export function Spoiler(props: ChildrenProps): Element {
  return element("Spoiler", props, { markdown: wrap("||") });
}

/** Inline code. Takes plain text. */
export function Code(props: ChildrenProps): Element {
  return element("Code", props, {
    markdown(node) {
      const content = plain(node);
      if (content.includes("\n")) fail(node, "use CodeBlock for multiline code");
      const ticks = fence(content, 1);
      const pad = content.startsWith("`") || content.endsWith("`") ? " " : "";
      return `${ticks}${pad}${content}${pad}${ticks}`;
    },
  });
}

export interface CodeBlockProps extends ChildrenProps {
  /** The language to highlight, such as `"ts"`. */
  language?: string;
}

/** A fenced code block. Takes plain text. */
export function CodeBlock(props: CodeBlockProps): Element {
  return element("CodeBlock", props, {
    block: true,
    markdown(node) {
      const content = plain(node);
      const language = props.language ?? "";
      if (!/^[\w+-]*$/.test(language)) fail(node, `${language} isn't a code language`);
      const ticks = fence(content, 3);
      return `${ticks}${language}\n${content}\n${ticks}`;
    },
  });
}

/** Plain text with Markdown characters escaped, for text you don't control. */
export function Literal(props: ChildrenProps): Element {
  return element("Literal", props, {
    markdown: (node) => plain(node).replace(/([\\`*_{}[\]()<>#+\-.!|~])/g, "\\$1"),
  });
}

export interface LinkProps extends ChildrenProps {
  href: string;
}

/** A Markdown link. */
export function Link(props: LinkProps): Element {
  return element("Link", props, {
    markdown(node) {
      const label = markdown(node).replace(/([[\]])/g, "\\$1");
      const href = url(node, props.href).replace(/\(/g, "%28").replace(/\)/g, "%29");
      return `[${label}](${href})`;
    },
  });
}

export interface HeadingProps extends ChildrenProps {
  /** @defaultValue 1 */
  level?: 1 | 2 | 3;
}

/** A heading on its own line. */
export function Heading(props: HeadingProps): Element {
  return element("Heading", props, {
    block: true,
    markdown: (node) => `${"#".repeat(props.level ?? 1)} ${markdown(node)}`,
  });
}

/** Small, muted text on its own line. */
export function Subtext(props: ChildrenProps): Element {
  return element("Subtext", props, { block: true, markdown: (node) => `-# ${markdown(node)}` });
}

/** A block quote. */
export function Quote(props: ChildrenProps): Element {
  return element("Quote", props, {
    block: true,
    markdown: (node) =>
      markdown(node)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n"),
  });
}

export interface ListProps extends ChildrenProps {
  /** Number the items instead of bulleting them. */
  ordered?: boolean;
}

/** A list of `ListItem`s. */
export function List(props: ListProps): Element {
  return element("List", props, {
    block: true,
    markdown: (node) =>
      visible(node)
        .map((item, index) => {
          if (item.kind !== "ListItem") fail(item, "List takes ListItem children");
          const prefix = props.ordered ? `${index + 1}. ` : "- ";
          return prefix + markdown(item).replace(/\n/g, `\n${" ".repeat(prefix.length)}`);
        })
        .join("\n"),
  });
}

/** An item in a `List`. */
export function ListItem(props: ChildrenProps): Element {
  return element("ListItem", props);
}

/** A line break. */
export function Br(): Element {
  return element("Br", {}, { markdown: () => "\n" });
}

export type MentionProps = { user: string } | { role: string } | { channel: string };

/**
 * Mentions a user, role or channel by ID. Mentions don't notify anyone unless the message's
 * `allowedMentions` allows it.
 *
 * @example
 * ```tsx
 * <Text>Started by <Mention user={userId} /></Text>
 * ```
 */
export function Mention(props: MentionProps): Element {
  return element("Mention", props, {
    markdown(node) {
      if ("user" in props) return `<@${snowflake(node, props.user)}>`;
      if ("role" in props) return `<@&${snowflake(node, props.role)}>`;
      return `<#${snowflake(node, props.channel)}>`;
    },
  });
}

export interface EmojiProps {
  /** A Unicode emoji, or a custom emoji's name. */
  name: string;
  /** A custom emoji's ID. */
  id?: string;
  animated?: boolean;
}

/** A Unicode or custom emoji. */
export function Emoji(props: EmojiProps): Element {
  return element("Emoji", props, {
    markdown(node) {
      if (!props.id) return props.name;
      if (!/^\w+$/.test(props.name)) fail(node, `${props.name} isn't a custom emoji name`);
      return `<${props.animated ? "a" : ""}:${props.name}:${snowflake(node, props.id)}>`;
    },
  });
}

const formats = {
  shortTime: "t",
  longTime: "T",
  shortDate: "d",
  longDate: "D",
  shortDateTime: "f",
  longDateTime: "F",
  relative: "R",
};

export interface TimestampProps {
  /** A date, or Unix seconds. */
  value: Date | number;
  /** @defaultValue "shortDateTime" */
  format?: keyof typeof formats;
}

/** A time that each reader sees in their own time zone. */
export function Timestamp(props: TimestampProps): Element {
  return element("Timestamp", props, {
    markdown(node) {
      const seconds =
        props.value instanceof Date ? Math.floor(props.value.getTime() / 1000) : props.value;
      if (!Number.isSafeInteger(seconds)) fail(node, "value must be a valid date or Unix seconds");
      return `<t:${seconds}:${formats[props.format ?? "shortDateTime"]}>`;
    },
  });
}
