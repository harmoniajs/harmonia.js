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

/** An integer from `0x000000` to `0xffffff`, or a `"#rrggbb"` string. */
export type Color = number | `#${string}`;

/** Discord's embed fields, with a {@link Color}, a thumbnail URL and a `Date` timestamp. */
export interface EmbedOptions extends Omit<
  APIEmbed,
  "color" | "footer" | "thumbnail" | "timestamp"
> {
  /** The color of the embed's border. */
  color?: Color;
  /** The footer text and an optional icon URL. */
  footer?: Omit<APIEmbedFooter, "icon_url"> & { iconUrl?: string };
  /** The thumbnail's image URL. */
  thumbnail?: string;
  /** A `Date` or an ISO 8601 timestamp. */
  timestamp?: Date | string;
}

/** Options for {@link ui.container}. */
export interface ContainerOptions {
  /** The color of the container's border. */
  accentColor?: Color;
  /** Hides the container behind a spoiler. */
  spoiler?: boolean;
}

/** Options for {@link ui.divider}. */
export interface DividerOptions {
  /**
   * The space around the divider.
   *
   * @defaultValue `"small"`
   */
  spacing?: "small" | "large";
  /**
   * Draws a line. Without one, the divider only adds space.
   *
   * @defaultValue `true`
   */
  line?: boolean;
}

/** Options for {@link ui.thumbnail} and {@link ui.media}. */
export interface MediaOptions {
  /** Alt text, up to 1,024 characters. */
  description?: string;
  /** Hides the image behind a spoiler. */
  spoiler?: boolean;
}

/** Options for {@link ui.file}. */
export interface FileOptions {
  /** Hides the file behind a spoiler. */
  spoiler?: boolean;
}

/** Options for {@link ui.link}. */
export interface LinkOptions {
  /** The button's text. */
  label: string;
  /** The URL the button opens. */
  url: string;
  /** An emoji name or Discord emoji object shown before the label. */
  emoji?: string | APIMessageComponentEmoji;
  /** Shows the button greyed out. */
  disabled?: boolean;
}

/** A top-level component, or a string for a text display. */
export type MessageChild = string | APIMessageTopLevelComponent;

/** A component that fits in a container, or a string for a text display. */
export type ContainerChild = string | APIComponentInContainer;

/** A text display, or a string for one. */
export type SectionText = string | APITextDisplayComponent;

/** The texts of a section followed by its thumbnail or button. */
export type SectionContent =
  | [SectionText, APISectionAccessoryComponent]
  | [SectionText, SectionText, APISectionAccessoryComponent]
  | [SectionText, SectionText, SectionText, APISectionAccessoryComponent];

/** A media gallery item, or a string for an image URL. */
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

function embed(options: EmbedOptions): APIEmbed {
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

function message(...children: MessageChild[]) {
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

function text(content: string): APITextDisplayComponent {
  if (!content.length || content.length > 4000) {
    throw new RangeError("Text must contain 1 to 4,000 characters");
  }
  return { type: ComponentType.TextDisplay, content };
}

function isContainerOptions(value: ContainerOptions | ContainerChild): value is ContainerOptions {
  return !isPrimitive(value, "string") && !("type" in value);
}

function container(...children: ContainerChild[]): APIContainerComponent;
function container(options: ContainerOptions, ...children: ContainerChild[]): APIContainerComponent;
function container(...args: (ContainerOptions | ContainerChild)[]): APIContainerComponent {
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

function divider(options: DividerOptions = {}): APISeparatorComponent {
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

function section(...content: SectionContent): APISectionComponent {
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

function media(url: string, options: MediaOptions = {}): APIMediaGalleryItem {
  if (options.description !== undefined && options.description.length > 1024) {
    throw new RangeError("Media descriptions can contain at most 1,024 characters");
  }
  const item: APIMediaGalleryItem = { media: { url } };
  if (options.description !== undefined) item.description = options.description;
  if (options.spoiler !== undefined) item.spoiler = options.spoiler;
  return item;
}

function thumbnail(url: string, options: MediaOptions = {}): APIThumbnailComponent {
  return { type: ComponentType.Thumbnail, ...media(url, options) };
}

function gallery(...items: GalleryItem[]): APIMediaGalleryComponent {
  if (!items.length || items.length > 10) {
    throw new RangeError("Media galleries hold 1 to 10 items");
  }
  return {
    type: ComponentType.MediaGallery,
    items: items.map((item) => (isPrimitive(item, "string") ? media(item) : item)),
  };
}

function file(url: string, options: FileOptions = {}): APIFileComponent {
  if (!url.startsWith("attachment://")) {
    throw new TypeError("Files must use an attachment:// URL");
  }
  const component: APIFileComponent = { type: ComponentType.File, file: { url } };
  if (options.spoiler !== undefined) component.spoiler = options.spoiler;
  return component;
}

function row(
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

function link(options: LinkOptions): APIButtonComponentWithURL {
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

/** Builds plain Discord message payloads and components. */
export const ui = {
  /**
   * Creates an embed.
   *
   * @param options - Discord's embed fields, with friendlier color, thumbnail and timestamp.
   * @throws TypeError or RangeError if `color` isn't a valid {@link Color}.
   */
  embed,
  /**
   * Creates a Components V2 message. Strings become text displays.
   *
   * @param children - The message's top-level components.
   * @returns A reply payload with Discord's Components V2 flag.
   * @throws RangeError if the message is empty, has more than 40 components in total or has
   * more than 4,000 characters of text.
   *
   * @example
   * ```ts
   * return ui.message(ui.container("### Transcription", ui.divider(), transcript));
   * ```
   */
  message,
  /**
   * Creates a text display.
   *
   * @param content - Markdown text, 1 to 4,000 characters.
   */
  text,
  /**
   * Creates a container. Strings become text displays.
   *
   * @param options - Optional. The border color and spoiler setting.
   * @param children - 1 to 10 components.
   *
   * @example
   * ```ts
   * ui.container("### Plan", ui.divider(), "Pro, renews monthly");
   * ui.container({ accentColor: "#5865f2" }, "### Plan");
   * ```
   */
  container,
  /**
   * Creates a divider.
   *
   * @param options - The spacing, and whether to draw a line.
   */
  divider,
  /**
   * Creates a section: 1 to 3 texts beside a thumbnail or button. Strings become text displays.
   *
   * @example
   * ```ts
   * ui.section(`**${user.displayName}**`, "Joined in 2021", ui.thumbnail(avatarUrl));
   * ```
   */
  section,
  /**
   * Creates a thumbnail for a section.
   *
   * @param url - The image URL.
   * @param options - Alt text and the spoiler setting.
   */
  thumbnail,
  /**
   * Creates a media gallery. Strings become image items.
   *
   * @param items - 1 to 10 image URLs or items from {@link ui.media}.
   *
   * @example
   * ```ts
   * ui.gallery(screenshotUrl, ui.media(diagramUrl, { description: "Architecture" }));
   * ```
   */
  gallery,
  /**
   * Creates a media gallery item with alt text or a spoiler.
   *
   * @param url - The image URL.
   * @param options - Alt text and the spoiler setting.
   */
  media,
  /**
   * Creates a file component for an uploaded attachment.
   *
   * @param url - An `attachment://` URL naming a file sent with the message.
   * @param options - The spoiler setting.
   */
  file,
  /**
   * Creates an action row of up to five buttons or one select menu.
   *
   * @throws RangeError or TypeError if the row is empty, too long or mixes buttons and selects.
   */
  row,
  /**
   * Creates a link button.
   *
   * @param options - The label, URL and optional emoji.
   */
  link,
} as const;
