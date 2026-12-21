import type { Element } from "solid-js";
import { element, markdown } from "./element.js";
import { fail, plain, url, visible, type Node } from "./node.js";

/** Props for components that only take children. */
export interface ChildrenProps {
  /** What goes inside. */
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

/** **Bold** text. */
export function Bold(props: ChildrenProps): Element {
  return element("Bold", props, { markdown: wrap("**") });
}

/** *Italic* text. */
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

/** Text that's hidden until someone clicks it. */
export function Spoiler(props: ChildrenProps): Element {
  return element("Spoiler", props, { markdown: wrap("||") });
}

/** Inline `code`. Only takes plain text. */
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

/** Props for {@link CodeBlock}. */
export interface CodeBlockProps extends ChildrenProps {
  /** The language to highlight, such as `"ts"`. */
  language?: string;
}

/** A code block. Only takes plain text. */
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

/** Text with its Markdown escaped. Use it for anything a user typed. */
export function Literal(props: ChildrenProps): Element {
  return element("Literal", props, {
    markdown: (node) => plain(node).replace(/([\\`*_{}[\]()<>#+\-.!|~])/g, "\\$1"),
  });
}

/** Props for {@link Link}. */
export interface LinkProps extends ChildrenProps {
  /** The page to open. */
  href: string;
}

/** A link in text. */
export function Link(props: LinkProps): Element {
  return element("Link", props, {
    markdown(node) {
      const label = markdown(node).replace(/([[\]])/g, "\\$1");
      const href = url(node, props.href).replace(/\(/g, "%28").replace(/\)/g, "%29");
      return `[${label}](${href})`;
    },
  });
}

/** Props for {@link Heading}. */
export interface HeadingProps extends ChildrenProps {
  /**
   * The heading's size, from 1 (largest) to 3.
   *
   * @defaultValue 1
   */
  level?: 1 | 2 | 3;
}

/** A heading, on its own line. */
export function Heading(props: HeadingProps): Element {
  return element("Heading", props, {
    block: true,
    markdown: (node) => `${"#".repeat(props.level ?? 1)} ${markdown(node)}`,
  });
}

/** Small grey text, on its own line. */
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

/** Props for {@link List}. */
export interface ListProps extends ChildrenProps {
  /**
   * Numbers the items.
   *
   * @defaultValue false
   */
  ordered?: boolean;
}

/** A list of {@link ListItem}s. */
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

/** An item in a {@link List}. */
export function ListItem(props: ChildrenProps): Element {
  return element("ListItem", props);
}

/** A line break. */
export function Br(): Element {
  return element("Br", {}, { markdown: () => "\n" });
}

/** The ID of the user, role or channel to mention. */
export type MentionProps = { user: string } | { role: string } | { channel: string };

/**
 * Mentions a user, role or channel. Nobody is notified unless `Message` sets `allowedMentions`.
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

/** Props for {@link Emoji}. */
export interface EmojiProps {
  /** A Unicode emoji, or a custom emoji's name. */
  name: string;
  /** A custom emoji's ID. */
  id?: string;
  /**
   * Whether a custom emoji is animated.
   *
   * @defaultValue false
   */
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

/** Props for {@link Timestamp}. */
export interface TimestampProps {
  /** A date, or Unix seconds. */
  value: Date | number;
  /**
   * How to show the date. `"relative"` counts, as in "5 minutes ago".
   *
   * @defaultValue "shortDateTime"
   */
  format?: keyof typeof formats;
}

/** A date and time in each reader's own time zone. */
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
