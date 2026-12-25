import type { Element } from "solid-js";
import type { AllowedMentions, ViewFields, ViewMessage } from "harmonia.js/integrations";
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
  type ButtonModal,
  Node,
  type Scope,
} from "./node.js";

/** Props for {@link Message}. */
export interface MessageProps extends ChildrenProps {
  /** Files to upload. Show them with {@link File}, or in a {@link Gallery}. */
  files?: ViewMessage["files"];
  /**
   * Who the message can notify.
   *
   * @defaultValue Nobody.
   */
  allowedMentions?: AllowedMentions;
}

/**
 * Wraps a message to upload files or allow mentions. Other messages don't need it.
 *
 * @example
 * ```tsx
 * <Message files={[{ attachment: report, name: "report.txt" }]}>
 *   <File url="attachment://report.txt" />
 * </Message>
 * ```
 */
export function Message(props: MessageProps): Element {
  return element("Message", props, { message: props });
}

/** Props for {@link Container}. */
export interface ContainerProps extends ChildrenProps {
  /** The color of the left border. */
  accentColor?: Color;
  /**
   * Blurs the container until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/**
 * Groups up to 10 components in a box.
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

/** A block of text, up to 4,000 characters. */
export function Text(props: ChildrenProps): Element {
  return element("Text", props, { component: (node) => text(markdown(node)) });
}

/** Props for {@link Section}. */
export interface SectionProps extends ChildrenProps {
  /** The {@link Thumbnail} or {@link Button} next to the text. */
  accessory: Element;
}

/**
 * Text next to a thumbnail or button.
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

/** Props for {@link Divider}. */
export interface DividerProps {
  /**
   * The space around the divider.
   *
   * @defaultValue "small"
   */
  spacing?: "small" | "large";
  /**
   * Draws a line. Without one, the divider is only space.
   *
   * @defaultValue true
   */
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

/** Props for {@link Thumbnail} and {@link Media}. */
export interface MediaProps {
  /** The image's URL, or `attachment://` and the name of an uploaded file. */
  url: string;
  /** Alt text, up to 1,024 characters. */
  description?: string;
  /**
   * Blurs the image until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/** A small image for a {@link Section}. */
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

/** An image in a {@link Gallery}. */
export function Media(props: MediaProps): Element {
  return element("Media", props, {
    media: (node) =>
      media(url(node, props.url, mediaProtocols), {
        description: props.description,
        spoiler: props.spoiler,
      }),
  });
}

/** Props for {@link File}. */
export interface FileProps {
  /** `attachment://` and the name of a file in the {@link Message}'s `files`. */
  url: string;
  /**
   * Hides the file until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/** Shows an uploaded file. */
export function File(props: FileProps): Element {
  return element("File", props, {
    component: () => file(props.url, { spoiler: props.spoiler }),
  });
}

/** Puts up to five buttons in a row. A control outside a `Row` gets its own. */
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
  /** A Unicode emoji or Discord's emoji object, shown before the label. */
  emoji?: string | APIMessageComponentEmoji;
  /**
   * Shows the button greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

/** Props of everything that a user can click or pick from. */
interface ControlProps {
  /**
   * Accepts clicks on older versions of the message, as long as a control with this ID is there and
   * isn't disabled. Use it when a click always means the same thing, such as a vote. It has to be
   * unique in the view and can contain up to 50 characters.
   *
   * @defaultValue None. A click is refused if the message changed in the meantime.
   */
  id?: string;
}

interface ColoredButtonProps extends ButtonBase, ControlProps {
  href?: never;
  /**
   * The button's color.
   *
   * @defaultValue "primary"
   */
  style?: "primary" | "secondary" | "success" | "danger";
}

interface ActionButtonProps extends ColoredButtonProps {
  /** Handles a click. */
  onClick: ActionHandler;
  modal?: never;
}

interface ModalButtonProps<Fields extends ViewFields> extends ColoredButtonProps {
  /** The modal to open. */
  modal: ButtonModal<Fields>;
  onClick?: never;
}

interface LinkButtonProps extends ButtonBase {
  /** The page to open. */
  href: string;
  id?: never;
  onClick?: never;
  modal?: never;
  style?: never;
}

/**
 * Props for {@link Button}: `onClick`, `modal` or `href`.
 *
 * @typeParam Fields - The modal's fields.
 */
export type ButtonProps<Fields extends ViewFields = ViewFields> =
  | ActionButtonProps
  | ModalButtonProps<Fields>
  | LinkButtonProps;

function toEmoji(emoji: string | APIMessageComponentEmoji | undefined) {
  // eslint-disable-next-line anti-slop/no-runtime-typeof
  return typeof emoji === "string" ? { name: emoji } : emoji;
}

/**
 * A button that runs `onClick`, or opens a `modal` or `href`. Its children are the label.
 *
 * @example
 * ```tsx
 * <Button onClick={() => setCount((n) => n + 1)}>Add one</Button>
 * <Button
 *   modal={{
 *     title: "Rename",
 *     fields: { name: field.text("New name") },
 *     onSubmit: ({ fields }) => setName(fields.name),
 *   }}
 * >
 *   Rename
 * </Button>
 * <Button href="https://example.com/docs">Docs</Button>
 * ```
 */
export function Button<Fields extends ViewFields>(props: ButtonProps<Fields>): Element {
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
          id: props.id,
          componentType: ComponentType.Button,
          handler: props.onClick,
          // Read once it opens, so that what it starts with can change without editing the message.
          modal: props.onClick ? undefined : () => props.modal,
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

interface SelectBase extends ControlProps {
  /** Handles a selection. `values` has what the user picked. */
  onChange: ActionHandler;
  /** The text shown before anything is picked, up to 150 characters. */
  placeholder?: string;
  /**
   * The fewest items the user has to pick.
   *
   * @defaultValue 1
   */
  minValues?: number;
  /**
   * The most items the user can pick, up to 25.
   *
   * @defaultValue 1
   */
  maxValues?: number;
  /**
   * Shows the menu greyed out.
   *
   * @defaultValue false
   */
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
      id: props.id,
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

/** Props for {@link Select}. */
export interface SelectProps extends SelectBase, ChildrenProps {}

/**
 * A menu of up to 25 {@link Option}s.
 *
 * @example
 * ```tsx
 * <Select placeholder="Pick a plan" onChange={({ values }) => setPlan(values[0]!)}>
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

/** Props for {@link Option}. */
export interface OptionProps extends ChildrenProps {
  /** The value `onChange` receives, up to 100 characters. */
  value: string;
  /** Smaller text under the label, up to 100 characters. */
  description?: string;
  /** A Unicode emoji or Discord's emoji object, shown before the label. */
  emoji?: string | APIMessageComponentEmoji;
  /**
   * Picks the option when the menu first shows.
   *
   * @defaultValue false
   */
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

/** An item in a {@link Select}. Its children are the label. */
export function Option(props: OptionProps): Element {
  return element("Option", props, { option: (node) => optionOf(node, props) });
}

/** A menu of the server's users. `values` has their IDs. */
export function UserSelect(props: SelectBase): Element {
  return element("UserSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.UserSelect, props),
  });
}

/** A menu of the server's roles. `values` has their IDs. */
export function RoleSelect(props: SelectBase): Element {
  return element("RoleSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.RoleSelect, props),
  });
}

/** A menu of the server's users and roles. `values` has their IDs. */
export function MentionableSelect(props: SelectBase): Element {
  return element("MentionableSelect", props, {
    component: (node, scope) => select(node, scope, ComponentType.MentionableSelect, props),
  });
}

/** Props for {@link ChannelSelect}. */
export interface ChannelSelectProps extends SelectBase {
  /**
   * The channel types to offer.
   *
   * @defaultValue Every type.
   */
  channelTypes?: ChannelType[];
}

/** A menu of the server's channels. `values` has their IDs. */
export function ChannelSelect(props: ChannelSelectProps): Element {
  return element("ChannelSelect", props, {
    component: (node, scope) => ({
      ...select(node, scope, ComponentType.ChannelSelect, props),
      channel_types: props.channelTypes,
    }),
  });
}
