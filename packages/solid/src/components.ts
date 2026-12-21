import type { Element } from "solid-js";
import type { InteractionReplyOptions } from "discord.js";
import {
  ButtonStyle,
  ComponentType,
  type APIButtonComponentWithCustomId,
  type APIMessageComponentEmoji,
  type APISelectMenuOption,
  type ChannelType,
} from "discord-api-types/v10";
import {
  container,
  divider,
  file,
  gallery,
  link,
  media,
  row,
  section,
  text,
  thumbnail,
  type Color,
} from "harmonia.js/ui";
import { blocks, element, markdown } from "./element.js";
import type { ChildrenProps } from "./format.js";
import {
  build,
  fail,
  isAccessory,
  isContainerChild,
  isControl,
  isTextDisplay,
  plain,
  url,
  visible,
  type ActionHandler,
  Node,
  type Scope,
} from "./node.js";

export interface MessageProps extends ChildrenProps {
  /** Files to upload. Show them with `File`, or in a `Gallery` with `attachment://` URLs. */
  files?: InteractionReplyOptions["files"];
  /**
   * Who the message may notify.
   *
   * @defaultValue `{ parse: [] }`, so mentions don't notify anyone.
   */
  allowedMentions?: InteractionReplyOptions["allowedMentions"];
}

/**
 * Sets message-wide options. A view only needs it for `files` or `allowedMentions`; otherwise it
 * can return its components directly. It must be the only top-level element.
 */
export function Message(props: MessageProps): Element {
  return element("Message", props, { message: props });
}

export interface ContainerProps extends ChildrenProps {
  /** The border color. */
  accentColor?: Color;
  spoiler?: boolean;
}

/**
 * Groups up to 10 components in a box. Text directly inside it becomes a text display.
 *
 * @example
 * ```tsx
 * <Container accentColor="#5865f2">
 *   <Heading>Plan</Heading>
 *   <Divider />
 *   Pro, renews monthly
 * </Container>
 * ```
 */
export function Container(props: ContainerProps): Element {
  return element("Container", props, {
    component: (node, scope) =>
      container(
        { accentColor: props.accentColor, spoiler: props.spoiler },
        ...blocks(node, scope, isContainerChild),
      ),
  });
}

/** A block of Markdown text, up to 4,000 characters. */
export function Text(props: ChildrenProps): Element {
  return element("Text", props, { component: (node) => text(markdown(node)) });
}

export interface SectionProps extends ChildrenProps {
  /** A `Thumbnail` or `Button` beside the text. */
  accessory: Element;
}

/**
 * Up to three texts beside a thumbnail or button.
 *
 * @example
 * ```tsx
 * <Section accessory={<Thumbnail url={avatarUrl} />}>
 *   <Bold>{user.displayName}</Bold> joined in 2021
 * </Section>
 * ```
 */
export function Section(props: SectionProps): Element {
  const slot = new Node("accessory", () => props.accessory);
  return element("Section", props, {
    component(node, scope) {
      const [first, second, third, extra] = blocks(node, scope, isTextDisplay);
      if (!first || extra) fail(node, "sections take 1 to 3 texts");
      const [child, more] = visible(slot);
      const accessory = child && !more && build(child, scope);
      if (!accessory || !isAccessory(accessory))
        return fail(node, "accessory must be a Thumbnail or Button");
      if (!second) return section(first, accessory);
      if (!third) return section(first, second, accessory);
      return section(first, second, third, accessory);
    },
  });
}

export interface DividerProps {
  /** @defaultValue "small" */
  spacing?: "small" | "large";
  /** Draw a line. Without one, the divider only adds space. @defaultValue true */
  line?: boolean;
}

/** Space between components, with a line by default. */
export function Divider(props: DividerProps): Element {
  return element("Divider", props, {
    component(node) {
      if (props.line !== undefined && props.line !== true && props.line !== false)
        fail(node, "line must be a boolean");
      return divider({ spacing: props.spacing, line: props.line });
    },
  });
}

const mediaProtocols = ["http:", "https:", "attachment:"];

export interface MediaProps {
  /** An image URL, or `attachment://` and the name of an uploaded file. */
  url: string;
  /** Alt text, up to 1,024 characters. */
  description?: string;
  spoiler?: boolean;
}

/** A small image, for a section's accessory. */
export function Thumbnail(props: MediaProps): Element {
  return element("Thumbnail", props, {
    component: (node) =>
      thumbnail(url(node, props.url, mediaProtocols), {
        description: props.description,
        spoiler: props.spoiler,
      }),
  });
}

/**
 * Up to 10 images in a grid.
 *
 * @example
 * ```tsx
 * <Gallery>
 *   <Media url={screenshotUrl} />
 *   <Media url={diagramUrl} description="How requests flow" />
 * </Gallery>
 * ```
 */
export function Gallery(props: ChildrenProps): Element {
  return element("Gallery", props, {
    component: (node) =>
      gallery(
        ...visible(node).map(
          (child) => child.media?.(child) ?? fail(child, "Gallery takes Media children"),
        ),
      ),
  });
}

/** An image in a `Gallery`. */
export function Media(props: MediaProps): Element {
  return element("Media", props, {
    media: (node) =>
      media(url(node, props.url, mediaProtocols), {
        description: props.description,
        spoiler: props.spoiler,
      }),
  });
}

export interface FileProps {
  /** `attachment://` and the name of a file in the message's `files`. */
  url: string;
  spoiler?: boolean;
}

/** Shows an uploaded file. */
export function File(props: FileProps): Element {
  return element("File", props, {
    component: () => file(props.url, { spoiler: props.spoiler }),
  });
}

/** A row of up to five buttons, or one select menu. */
export function Row(props: ChildrenProps): Element {
  return element("Row", props, {
    component: (node, scope) =>
      row(
        ...visible(node).map((child) => {
          const control = build(child, scope);
          return isControl(control) ? control : fail(child, `${child.kind} can't go inside Row`);
        }),
      ),
  });
}

interface ButtonBase extends ChildrenProps {
  emoji?: string | APIMessageComponentEmoji;
  disabled?: boolean;
}

interface ActionButtonProps extends ButtonBase {
  href?: never;
  onClick: ActionHandler;
  /** @defaultValue "primary" */
  style?: "primary" | "secondary" | "success" | "danger";
}

interface LinkButtonProps extends ButtonBase {
  href: string;
  onClick?: never;
  style?: never;
}

export type ButtonProps = ActionButtonProps | LinkButtonProps;

function toEmoji(emoji: string | APIMessageComponentEmoji | undefined) {
  // eslint-disable-next-line anti-slop/no-runtime-typeof
  return typeof emoji === "string" ? { name: emoji } : emoji;
}

/**
 * A button. With `onClick`, it runs the handler and updates the view. With `href`, it opens a
 * link. A single button gets its own row. Use `Row` to group buttons.
 *
 * @example
 * ```tsx
 * <Button onClick={() => setCount((n) => n + 1)}>Add one</Button>
 * <Button href="https://example.com/docs">Docs</Button>
 * ```
 */
export function Button(props: ButtonProps): Element {
  const styles = {
    primary: ButtonStyle.Primary,
    secondary: ButtonStyle.Secondary,
    success: ButtonStyle.Success,
    danger: ButtonStyle.Danger,
  } as const;
  return element("Button", props, {
    component(node, scope) {
      const label = plain(node);
      const emoji = toEmoji(props.emoji);
      if (label.length > 80) fail(node, "button labels can contain at most 80 characters");
      if (props.href !== undefined) {
        if (!label) fail(node, "link buttons need a label");
        return link({ label, url: url(node, props.href), emoji, disabled: props.disabled });
      }
      if (!label && !emoji) fail(node, "buttons need a label or an emoji");
      const button: APIButtonComponentWithCustomId = {
        type: ComponentType.Button,
        style: styles[props.style ?? "primary"],
        custom_id: scope.action(node, {
          componentType: ComponentType.Button,
          handler: props.onClick,
          disabled: props.disabled ?? false,
        }),
      };
      if (label) button.label = label;
      if (emoji) button.emoji = emoji;
      if (props.disabled !== undefined) button.disabled = props.disabled;
      return button;
    },
  });
}

interface SelectBase {
  /** Runs with the chosen values. */
  onChange: ActionHandler;
  placeholder?: string;
  /** @defaultValue 1 */
  minValues?: number;
  /** @defaultValue 1 */
  maxValues?: number;
  disabled?: boolean;
}

type SelectType =
  | ComponentType.StringSelect
  | ComponentType.UserSelect
  | ComponentType.RoleSelect
  | ComponentType.MentionableSelect
  | ComponentType.ChannelSelect;

function select<Type extends SelectType>(
  node: Node,
  scope: Scope,
  type: Type,
  props: SelectBase,
  values?: readonly string[],
) {
  const minValues = props.minValues ?? 1;
  const maxValues = props.maxValues ?? 1;
  const choices = values?.length ?? 25;
  if (
    !Number.isInteger(minValues) ||
    !Number.isInteger(maxValues) ||
    minValues < 0 ||
    maxValues < Math.max(1, minValues) ||
    maxValues > choices
  )
    fail(node, `minValues and maxValues must be between 0 and ${choices}, in order`);
  if ((props.placeholder?.length ?? 0) > 150)
    fail(node, "placeholders can contain at most 150 characters");
  const disabled = props.disabled ?? false;
  return {
    type,
    custom_id: scope.action(node, {
      componentType: type,
      handler: props.onChange,
      disabled,
      values,
      minValues,
      maxValues,
    }),
    placeholder: props.placeholder,
    min_values: minValues,
    max_values: maxValues,
    disabled,
  };
}

export interface SelectProps extends SelectBase, ChildrenProps {}

/**
 * A menu of up to 25 `Option`s. `onChange` receives the chosen values.
 *
 * @example
 * ```tsx
 * <Select placeholder="Pick a plan" onChange={({ values }) => setPlan(values[0])}>
 *   <Option value="free">Free</Option>
 *   <Option value="pro" description="Renews monthly">Pro</Option>
 * </Select>
 * ```
 */
export function Select(props: SelectProps): Element {
  return element("Select", props, {
    component(node, scope) {
      const options = visible(node).map(
        (child) => child.option?.(child) ?? fail(child, "Select takes Option children"),
      );
      if (!options.length || options.length > 25) fail(node, "selects take 1 to 25 options");
      const values = options.map((option) => option.value);
      if (new Set(values).size !== values.length) fail(node, "option values must be unique");
      return {
        ...select(node, scope, ComponentType.StringSelect, props, values),
        options,
      };
    },
  });
}

export interface OptionProps extends ChildrenProps {
  value: string;
  description?: string;
  emoji?: string | APIMessageComponentEmoji;
  /** Selected when the menu first shows. */
  default?: boolean;
}

function optionOf(node: Node, props: OptionProps): APISelectMenuOption {
  const label = plain(node);
  if (!label || !props.value || label.length > 100 || props.value.length > 100)
    fail(node, "option labels and values can contain 1 to 100 characters");
  if ((props.description?.length ?? 0) > 100)
    fail(node, "option descriptions can contain at most 100 characters");
  const option: APISelectMenuOption = { label, value: props.value };
  if (props.description) option.description = props.description;
  const emoji = toEmoji(props.emoji);
  if (emoji) option.emoji = emoji;
  if (props.default) option.default = true;
  return option;
}

/** A choice in a `Select`. Its children are the label. */
export function Option(props: OptionProps): Element {
  return element("Option", props, { option: (node) => optionOf(node, props) });
}

/** A menu of the server's members. `onChange` receives user IDs. */
export function UserSelect(props: SelectBase): Element {
  return element("UserSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.UserSelect, props),
  });
}

/** A menu of the server's roles. `onChange` receives role IDs. */
export function RoleSelect(props: SelectBase): Element {
  return element("RoleSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.RoleSelect, props),
  });
}

/** A menu of members and roles. `onChange` receives their IDs. */
export function MentionableSelect(props: SelectBase): Element {
  return element("MentionableSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.MentionableSelect, props),
  });
}

export interface ChannelSelectProps extends SelectBase {
  /** The channel types to offer. */
  channelTypes?: ChannelType[];
}

/** A menu of the server's channels. `onChange` receives channel IDs. */
export function ChannelSelect(props: ChannelSelectProps): Element {
  return element("ChannelSelect", props, {
    component: (node, scope) => ({
      ...select(node, scope, ComponentType.ChannelSelect, props),
      channel_types: props.channelTypes,
    }),
  });
}
