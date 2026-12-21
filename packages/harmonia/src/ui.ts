import {
  ButtonStyle,
  ComponentType,
  MessageFlags,
  SeparatorSpacingSize,
} from "discord-api-types/v10";
import type {
  APIActionRowComponent,
  APIButtonComponentWithURL,
  APIComponentInContainer,
  APIComponentInMessageActionRow,
  APIContainerComponent,
  APIEmbed,
  APIEmbedFooter,
  APIFileComponent,
  APIMediaGalleryComponent,
  APIMediaGalleryItem,
  APIMessageComponentEmoji,
  APIMessageTopLevelComponent,
  APISectionAccessoryComponent,
  APISectionComponent,
  APISeparatorComponent,
  APITextDisplayComponent,
  APIThumbnailComponent,
} from "discord-api-types/v10";

import { isPrimitive } from "./internal/values.js";

/** A number such as `0x5865f2`, or a string such as `"#5865f2"`. */
export type Color = number | `#${string}`;

/** Options for {@link embed}: Discord's embed fields, with simpler colors, images and dates. */
export interface EmbedOptions extends Omit<
  APIEmbed,
  "color" | "footer" | "thumbnail" | "timestamp"
> {
  /** The color of the left border. */
  color?: Color;
  /** Text at the bottom, with an optional icon. */
  footer?: Omit<APIEmbedFooter, "icon_url"> & { iconUrl?: string };
  /** The URL of a small image in the corner. */
  thumbnail?: string;
  /** A date shown in the footer, or its ISO 8601 text. */
  timestamp?: Date | string;
}

/** Options for {@link container}. */
export interface ContainerOptions {
  /** The color of the left border. */
  accentColor?: Color;
  /**
   * Blurs the container until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/** Options for {@link divider}. */
export interface DividerOptions {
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

/** Options for {@link thumbnail} and {@link media}. */
export interface MediaOptions {
  /** Alt text, up to 1,024 characters. */
  description?: string;
  /**
   * Blurs the image until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/** Options for {@link file}. */
export interface FileOptions {
  /**
   * Hides the file until someone clicks it.
   *
   * @defaultValue false
   */
  spoiler?: boolean;
}

/** Options for {@link link}. */
export interface LinkOptions {
  /** The button's text, up to 80 characters. */
  label: string;
  /** The page to open. */
  url: string;
  /** A Unicode emoji or Discord's emoji object, shown before the label. */
  emoji?: string | APIMessageComponentEmoji;
  /**
   * Shows the button greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

/** Something that goes in a message. Strings become text. */
export type MessageChild = string | APIMessageTopLevelComponent;

/** Something that goes in a container. Strings become text. */
export type ContainerChild = string | APIComponentInContainer;

/** A section's text. */
export type SectionText = string | APITextDisplayComponent;

/** One to three texts, then a thumbnail or button. */
export type SectionContent =
  | [SectionText, APISectionAccessoryComponent]
  | [SectionText, SectionText, APISectionAccessoryComponent]
  | [SectionText, SectionText, SectionText, APISectionAccessoryComponent];

/** An image URL, or an item from {@link media}. */
export type GalleryItem = string | APIMediaGalleryItem;

type Component =
  | APIMessageTopLevelComponent
  | APIComponentInMessageActionRow
  | APISectionAccessoryComponent;

function resolveColor(color: Color): number {
  if (isPrimitive(color, "number")) {
    if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
      throw new RangeError("Discord colors must be integers between 0x000000 and 0xffffff");
    }
    return color;
  }

  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new TypeError('Discord hex colors must use the format "#rrggbb"');
  }
  return Number.parseInt(color.slice(1), 16);
}

/**
 * Creates an embed.
 *
 * @param options - The embed's fields.
 * @returns The embed, for a message's `embeds`.
 * @throws TypeError or RangeError if `color` isn't a valid {@link Color}.
 *
 * @example
 * ```ts
 * return { embeds: [ui.embed({ title: "Bot status", color: "#57f287", timestamp: new Date() })] };
 * ```
 */
export function embed(options: EmbedOptions): APIEmbed {
  const { color, footer, thumbnail, timestamp, ...data } = options;
  const result: APIEmbed = { ...data };

  if (color !== undefined) result.color = resolveColor(color);
  if (timestamp !== undefined) {
    result.timestamp = timestamp instanceof Date ? timestamp.toISOString() : timestamp;
  }
  if (thumbnail !== undefined) result.thumbnail = { url: thumbnail };
  if (footer !== undefined) {
    const { iconUrl, ...footerData } = footer;
    result.footer = iconUrl === undefined ? footerData : { ...footerData, icon_url: iconUrl };
  }

  return result;
}

function nested(component: Component): readonly Component[] {
  switch (component.type) {
    case ComponentType.Container:
    case ComponentType.ActionRow:
      return component.components;
    case ComponentType.Section:
      return [...component.components, component.accessory];
    default:
      return [];
  }
}

/**
 * Creates a Components V2 message.
 *
 * @param children - The message's components. Strings become text.
 * @returns A reply for a handler to return.
 * @throws RangeError if the message is empty, or has over 40 components or 4,000 characters.
 *
 * @example
 * ```ts
 * return ui.message(ui.container("### Transcription", ui.divider(), transcript));
 * ```
 */
export function message(...children: MessageChild[]) {
  const components = children.map((child) => (isPrimitive(child, "string") ? text(child) : child));
  if (!components.length) throw new RangeError("Messages need at least one component");

  let count = 0;
  let length = 0;
  const measure = (component: Component) => {
    count++;
    if (component.type === ComponentType.TextDisplay) length += component.content.length;
    nested(component).forEach(measure);
  };
  components.forEach(measure);
  if (count > 40) throw new RangeError("Messages can contain at most 40 components");
  if (length > 4000) throw new RangeError("Messages can contain at most 4,000 characters of text");

  return {
    components,
    flags: MessageFlags.IsComponentsV2 as const,
  };
}

/**
 * Creates a block of Markdown text.
 *
 * @param content - Up to 4,000 characters.
 * @returns The text display.
 * @throws RangeError if the text is empty or too long.
 */
export function text(content: string): APITextDisplayComponent {
  if (!content.length || content.length > 4000) {
    throw new RangeError("Text must contain 1 to 4,000 characters");
  }
  return { type: ComponentType.TextDisplay, content };
}

function isContainerOptions(value: ContainerOptions | ContainerChild): value is ContainerOptions {
  return !isPrimitive(value, "string") && !("type" in value);
}

/**
 * Groups components in a box.
 *
 * @param children - 1 to 10 components. Strings become text.
 * @returns The container.
 * @throws RangeError if it's empty or has over 10 components.
 *
 * @example
 * ```ts
 * ui.container("### Plan", ui.divider(), "Pro, renews monthly");
 * ```
 */
export function container(...children: ContainerChild[]): APIContainerComponent;
/**
 * Groups components in a box with a colored border or a spoiler.
 *
 * @param options - The border color and spoiler setting.
 * @param children - 1 to 10 components. Strings become text.
 * @returns The container.
 * @throws RangeError if it's empty or has over 10 components, or the color is invalid.
 *
 * @example
 * ```ts
 * ui.container({ accentColor: "#5865f2" }, "### Plan", "Pro, renews monthly");
 * ```
 */
export function container(
  options: ContainerOptions,
  ...children: ContainerChild[]
): APIContainerComponent;
export function container(...args: (ContainerOptions | ContainerChild)[]): APIContainerComponent {
  const [first] = args;
  const hasOptions = first !== undefined && isContainerOptions(first);
  const options: ContainerOptions = hasOptions ? first : {};
  const components = args.slice(hasOptions ? 1 : 0).map((child) => {
    if (isContainerOptions(child)) throw new TypeError("Container options must come first");
    return isPrimitive(child, "string") ? text(child) : child;
  });
  if (!components.length || components.length > 10) {
    throw new RangeError("Containers hold 1 to 10 components");
  }

  const component: APIContainerComponent = { type: ComponentType.Container, components };
  if (options.accentColor !== undefined) {
    component.accent_color = resolveColor(options.accentColor);
  }
  if (options.spoiler !== undefined) component.spoiler = options.spoiler;
  return component;
}

/**
 * Adds space between components, with a line by default.
 *
 * @param options - The spacing, and whether to draw a line.
 * @returns The separator.
 */
export function divider(options: DividerOptions = {}): APISeparatorComponent {
  const component: APISeparatorComponent = {
    type: ComponentType.Separator,
    divider: options.line ?? true,
  };
  if (options.spacing !== undefined) {
    component.spacing =
      options.spacing === "large" ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small;
  }
  return component;
}

function isSectionText(value: SectionText | APISectionAccessoryComponent): value is SectionText {
  return isPrimitive(value, "string") || value.type === ComponentType.TextDisplay;
}

/**
 * Puts text next to a thumbnail or button.
 *
 * @param content - One to three texts, then the thumbnail or button.
 * @returns The section.
 * @throws TypeError or RangeError if the last item isn't a thumbnail or button, or there aren't one
 * to three texts.
 *
 * @example
 * ```ts
 * ui.section(`**${user.displayName}**`, "Joined in 2021", ui.thumbnail(avatarUrl));
 * ```
 */
export function section(...content: SectionContent): APISectionComponent {
  const accessory = content.at(-1);
  const texts = content.slice(0, -1);
  if (accessory === undefined || isSectionText(accessory)) {
    throw new TypeError("Sections end with a thumbnail or button");
  }
  if (!texts.length || texts.length > 3 || !texts.every(isSectionText)) {
    throw new RangeError("Sections take 1 to 3 texts before the accessory");
  }
  return {
    type: ComponentType.Section,
    components: texts.map((value) => (isPrimitive(value, "string") ? text(value) : value)),
    accessory,
  };
}

/**
 * Creates a gallery image with alt text or a spoiler.
 *
 * @param url - The image's URL.
 * @param options - Alt text and the spoiler setting.
 * @returns The image, for {@link gallery}.
 * @throws RangeError if the alt text is over 1,024 characters.
 */
export function media(url: string, options: MediaOptions = {}): APIMediaGalleryItem {
  if (options.description !== undefined && options.description.length > 1024) {
    throw new RangeError("Media descriptions can contain at most 1,024 characters");
  }
  const item: APIMediaGalleryItem = { media: { url } };
  if (options.description !== undefined) item.description = options.description;
  if (options.spoiler !== undefined) item.spoiler = options.spoiler;
  return item;
}

/**
 * Creates a small image for a {@link section}.
 *
 * @param url - The image's URL.
 * @param options - Alt text and the spoiler setting.
 * @returns The thumbnail.
 * @throws RangeError if the alt text is over 1,024 characters.
 */
export function thumbnail(url: string, options: MediaOptions = {}): APIThumbnailComponent {
  return { type: ComponentType.Thumbnail, ...media(url, options) };
}

/**
 * Shows images in a grid.
 *
 * @param items - 1 to 10 image URLs, or images from {@link media}.
 * @returns The gallery.
 * @throws RangeError if there are no images or over 10.
 *
 * @example
 * ```ts
 * ui.gallery(screenshotUrl, ui.media(diagramUrl, { description: "How requests flow" }));
 * ```
 */
export function gallery(...items: GalleryItem[]): APIMediaGalleryComponent {
  if (!items.length || items.length > 10) {
    throw new RangeError("Media galleries hold 1 to 10 items");
  }
  return {
    type: ComponentType.MediaGallery,
    items: items.map((item) => (isPrimitive(item, "string") ? media(item) : item)),
  };
}

/**
 * Shows a file uploaded with the message.
 *
 * @param url - `attachment://` and the file's name.
 * @param options - The spoiler setting.
 * @returns The file component.
 * @throws TypeError if the URL doesn't start with `attachment://`.
 */
export function file(url: string, options: FileOptions = {}): APIFileComponent {
  if (!url.startsWith("attachment://")) {
    throw new TypeError("Files must use an attachment:// URL");
  }
  const component: APIFileComponent = { type: ComponentType.File, file: { url } };
  if (options.spoiler !== undefined) component.spoiler = options.spoiler;
  return component;
}

/**
 * Puts buttons or a select menu in a row.
 *
 * @param components - One to five buttons, or one select menu.
 * @returns The action row, for a message's `components`.
 * @throws RangeError or TypeError if the row is empty, too long or mixes buttons with a menu.
 */
export function row(
  ...components: APIComponentInMessageActionRow[]
): APIActionRowComponent<APIComponentInMessageActionRow> {
  if (components.length === 0) {
    throw new RangeError("Discord action rows must contain at least one component");
  }

  const buttons = components.filter((component) => component.type === ComponentType.Button);
  const selects = components.filter((component) =>
    [
      ComponentType.StringSelect,
      ComponentType.UserSelect,
      ComponentType.RoleSelect,
      ComponentType.MentionableSelect,
      ComponentType.ChannelSelect,
    ].includes(component.type),
  );

  if (buttons.length === components.length) {
    if (buttons.length > 5) {
      throw new RangeError("Discord action rows can contain at most five buttons");
    }
  } else if (selects.length === components.length) {
    if (selects.length !== 1) {
      throw new RangeError("Discord action rows can contain only one select menu");
    }
  } else if (buttons.length + selects.length === components.length) {
    throw new TypeError("Discord action rows cannot mix buttons and select menus");
  } else {
    throw new TypeError("Unsupported component type in Discord action row");
  }

  return { type: ComponentType.ActionRow, components };
}

/**
 * Creates a button that opens a URL.
 *
 * @param options - The label, URL and optional emoji.
 * @returns The button, for a {@link row} or {@link section}.
 */
export function link(options: LinkOptions): APIButtonComponentWithURL {
  const component: APIButtonComponentWithURL = {
    type: ComponentType.Button,
    style: ButtonStyle.Link,
    label: options.label,
    url: options.url,
  };

  if (options.emoji !== undefined) {
    component.emoji = isPrimitive(options.emoji, "string")
      ? { name: options.emoji }
      : options.emoji;
  }
  if (options.disabled !== undefined) component.disabled = options.disabled;

  return component;
}
