import type { InteractionReplyOptions, MessageComponentInteraction } from "discord.js";
import type { Color } from "harmonia.js/ui";
import { component, type Element } from "./renderer.js";

export interface ChildrenProps {
  children?: Element;
}
export interface ContainerProps extends ChildrenProps {
  accentColor?: Color;
  spoiler?: boolean;
}
export interface ActionContext {
  interaction: MessageComponentInteraction;
  values: readonly string[];
}
export type ActionHandler = (context: ActionContext) => void | Promise<void>;
export interface ButtonProps extends ChildrenProps {
  action: string;
  onClick: ActionHandler;
  style?: "primary" | "secondary" | "success" | "danger";
  emoji?: string;
  disabled?: boolean;
}
export interface SelectProps extends ChildrenProps {
  action: string;
  onChange: ActionHandler;
  placeholder?: string;
  minValues?: number;
  maxValues?: number;
  disabled?: boolean;
}
export interface MediaProps extends ChildrenProps {
  url: string;
  description?: string;
  spoiler?: boolean;
}

export const Message = component<
  ChildrenProps & {
    allowedMentions?: InteractionReplyOptions["allowedMentions"];
    files?: InteractionReplyOptions["files"];
  }
>("Message");
export const Container = component<ContainerProps>("Container");
export const Text = component<ChildrenProps>("Text");
export const Row = component<ChildrenProps>("Row");
export const Section = component<ChildrenProps>("Section");
export const Divider = component<ChildrenProps & { spacing?: "small" | "large"; line?: boolean }>(
  "Divider",
);
export const Thumbnail = component<MediaProps>("Thumbnail");
export const MediaGallery = component<ChildrenProps>("MediaGallery");
export const MediaItem = component<MediaProps>("MediaItem");
export const File = component<ChildrenProps & { url: string; spoiler?: boolean }>("File");
export const Button = component<ButtonProps>("Button");
export const LinkButton = component<
  ChildrenProps & { href: string; emoji?: string; disabled?: boolean }
>("LinkButton");
export const StringSelect = component<SelectProps>("StringSelect");
export const UserSelect = component<SelectProps>("UserSelect");
export const RoleSelect = component<SelectProps>("RoleSelect");
export const ChannelSelect = component<SelectProps & { channelTypes?: readonly number[] }>(
  "ChannelSelect",
);
export const MentionableSelect = component<SelectProps>("MentionableSelect");
export const Option = component<
  ChildrenProps & {
    value: string;
    description?: string;
    emoji?: string;
    default?: boolean;
  }
>("Option");

export const Bold = component<ChildrenProps>("Bold");
export const Italic = component<ChildrenProps>("Italic");
export const Underline = component<ChildrenProps>("Underline");
export const Strikethrough = component<ChildrenProps>("Strikethrough");
export const Spoiler = component<ChildrenProps>("Spoiler");
export const Code = component<ChildrenProps>("Code");
export const CodeBlock = component<ChildrenProps & { language?: string }>("CodeBlock");
export const Literal = component<ChildrenProps>("Literal");
export const Link = component<ChildrenProps & { href: string }>("Link");
export const Heading = component<ChildrenProps & { level?: 1 | 2 | 3 }>("Heading");
export const Quote = component<ChildrenProps>("Quote");
export const List = component<ChildrenProps & { ordered?: boolean }>("List");
export const ListItem = component<ChildrenProps>("ListItem");
export const Br = component<ChildrenProps>("Br");
export const UserMention = component<ChildrenProps & { id: string }>("UserMention");
export const RoleMention = component<ChildrenProps & { id: string }>("RoleMention");
export const ChannelMention = component<ChildrenProps & { id: string }>("ChannelMention");
export const Emoji = component<ChildrenProps & { id?: string; name: string; animated?: boolean }>(
  "Emoji",
);
export const Timestamp = component<
  ChildrenProps & {
    value: Date | number;
    format?:
      | "shortTime"
      | "longTime"
      | "shortDate"
      | "longDate"
      | "shortDateTime"
      | "longDateTime"
      | "relative";
  }
>("Timestamp");
