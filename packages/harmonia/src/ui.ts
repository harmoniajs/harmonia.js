// discord-api-types rather than discord.js, so the HTTP entry can export these helpers to Workers.
import { ButtonStyle, ComponentType, MessageFlags } from "discord-api-types/v10";
import type {
  APIActionRowComponent,
  APIButtonComponentWithURL,
  APIComponentInContainer,
  APIComponentInMessageActionRow,
  APIContainerComponent,
  APIEmbed,
  APIEmbedFooter,
  APIMessageComponentEmoji,
  APIMessageTopLevelComponent,
  APISectionAccessoryComponent,
  APISectionComponent,
  APISeparatorComponent,
  APIThumbnailComponent,
} from "discord-api-types/v10";

import { isPrimitive } from "./internal/values.js";

export type Color = number | `#${string}`;

export interface EmbedOptions extends Omit<
  APIEmbed,
  "color" | "footer" | "thumbnail" | "timestamp"
> {
  color?: Color;
  footer?: Omit<APIEmbedFooter, "icon_url"> & { iconUrl?: string };
  thumbnail?: string;
  timestamp?: Date | string;
}

export interface ContainerOptions {
  accentColor?: Color;
  spoiler?: boolean;
}

export interface LinkOptions {
  label: string;
  url: string;
  emoji?: string | APIMessageComponentEmoji;
  disabled?: boolean;
}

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

function message(...components: APIMessageTopLevelComponent[]) {
  return {
    components,
    flags: MessageFlags.IsComponentsV2 as const,
  };
}

function container(
  options: ContainerOptions,
  ...children: (string | APIComponentInContainer)[]
): APIContainerComponent {
  const component: APIContainerComponent = {
    components: children.map((child) =>
      isPrimitive(child, "string") ? { type: ComponentType.TextDisplay, content: child } : child,
    ),
    type: ComponentType.Container,
  };

  if (options.accentColor !== undefined) {
    component.accent_color = resolveColor(options.accentColor);
  }
  if (options.spoiler !== undefined) component.spoiler = options.spoiler;

  return component;
}

function divider(): APISeparatorComponent {
  return { type: ComponentType.Separator, divider: true };
}

function section(content: string, accessory: APISectionAccessoryComponent): APISectionComponent {
  return {
    type: ComponentType.Section,
    components: [{ type: ComponentType.TextDisplay, content }],
    accessory,
  };
}

function thumbnail(url: string): APIThumbnailComponent {
  return { type: ComponentType.Thumbnail, media: { url } };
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

export const ui = {
  embed,
  message,
  container,
  divider,
  section,
  thumbnail,
  row,
  link,
} as const;
