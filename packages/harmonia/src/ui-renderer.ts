/* eslint-disable anti-slop/no-runtime-typeof -- Validate renderer properties at the wire boundary. */
import type {
  InteractionReplyOptions,
  APIMessageTopLevelComponent,
  APIComponentInContainer,
  APIComponentInMessageActionRow,
  APITextDisplayComponent,
  APIThumbnailComponent,
} from "discord.js";
import { ComponentType, ButtonStyle, ChannelType } from "discord.js";
import { ui, type MediaOptions } from "./ui.js";
import { isObject, toError } from "./internal/values.js";

import {
  fail,
  prop,
  required,
  raw,
  url,
  size,
  color,
  visibleChildren,
  MessageRenderError,
  type MessageNode,
} from "./ui-node.js";
import { textChildren } from "./ui-text.js";
export type { MessageNode } from "./ui-node.js";
type RenderNode = MessageNode;

type Wire = APIMessageTopLevelComponent | APIComponentInMessageActionRow | APIThumbnailComponent;
export interface MessageRenderOptions {
  action?: (node: MessageNode, action: MessageAction) => string;
}
export interface MessageAction {
  name: string;
  kind: string;
  disabled: boolean;
  values?: readonly string[];
  minValues?: number;
  maxValues?: number;
}

const selectTypes = new Map<string, number>([
  ["StringSelect", ComponentType.StringSelect],
  ["UserSelect", ComponentType.UserSelect],
  ["RoleSelect", ComponentType.RoleSelect],
  ["MentionableSelect", ComponentType.MentionableSelect],
  ["ChannelSelect", ComponentType.ChannelSelect],
]);

const selectableChannels = new Set<ChannelType>([
  ChannelType.GuildText,
  ChannelType.GuildVoice,
  ChannelType.GuildCategory,
  ChannelType.GuildAnnouncement,
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
  ChannelType.GuildStageVoice,
  ChannelType.GuildDirectory,
  ChannelType.GuildForum,
  ChannelType.GuildMedia,
]);

const buttonStyles = new Map<
  string,
  ButtonStyle.Primary | ButtonStyle.Secondary | ButtonStyle.Success | ButtonStyle.Danger
>([
  ["primary", ButtonStyle.Primary],
  ["secondary", ButtonStyle.Secondary],
  ["success", ButtonStyle.Success],
  ["danger", ButtonStyle.Danger],
]);

const topKinds = new Set([
  "Container",
  "Text",
  "Row",
  "Section",
  "Divider",
  "MediaGallery",
  "File",
]);

function isControl(value: Wire): value is APIComponentInMessageActionRow {
  return (
    value.type === ComponentType.Button ||
    value.type === ComponentType.StringSelect ||
    value.type === ComponentType.UserSelect ||
    value.type === ComponentType.RoleSelect ||
    value.type === ComponentType.ChannelSelect ||
    value.type === ComponentType.MentionableSelect
  );
}

function isContainerChild(value: Wire): value is APIComponentInContainer {
  return (
    value.type === ComponentType.ActionRow ||
    value.type === ComponentType.Section ||
    value.type === ComponentType.TextDisplay ||
    value.type === ComponentType.Separator ||
    value.type === ComponentType.MediaGallery ||
    value.type === ComponentType.File
  );
}

function isMessageChild(value: Wire): value is APIMessageTopLevelComponent {
  return isContainerChild(value) || value.type === ComponentType.Container;
}

function allowedMentions(node: MessageNode): InteractionReplyOptions["allowedMentions"] {
  const value = node.props.get("allowedMentions");
  if (value === undefined) return { parse: [] };
  if (!isObject(value)) fail(node, "allowedMentions must be an object");
  const parse = "parse" in value ? value.parse : undefined;
  const users = "users" in value ? value.users : undefined;
  const roles = "roles" in value ? value.roles : undefined;
  const repliedUser = "repliedUser" in value ? value.repliedUser : undefined;
  if (
    parse !== undefined &&
    (!Array.isArray(parse) ||
      !parse.every(
        (item): item is "users" | "roles" | "everyone" =>
          item === "users" || item === "roles" || item === "everyone",
      ))
  )
    fail(node, "invalid allowedMentions.parse");
  if (
    users !== undefined &&
    (!Array.isArray(users) || !users.every((item): item is string => typeof item === "string"))
  )
    fail(node, "invalid allowedMentions.users");
  if (
    roles !== undefined &&
    (!Array.isArray(roles) || !roles.every((item): item is string => typeof item === "string"))
  )
    fail(node, "invalid allowedMentions.roles");
  if (repliedUser !== undefined && typeof repliedUser !== "boolean")
    fail(node, "invalid allowedMentions.repliedUser");
  return { parse, users, roles, repliedUser };
}

function mediaOptions(node: MessageNode): MediaOptions {
  return {
    description: prop(node, "description", "") || undefined,
    spoiler: prop(node, "spoiler", false),
  };
}

export function renderMessage(
  root: RenderNode,
  options: MessageRenderOptions = {},
): InteractionReplyOptions {
  const roots = visibleChildren(root);
  const message = roots[0];
  if (roots.length !== 1 || message?.kind !== "Message") fail(root, "render exactly one Message");
  const actions = new Set<string>();

  const collect = (parent: RenderNode, allowed: Set<string>): Wire[] =>
    visibleChildren(parent).map((child) => {
      if (!allowed.has(child.kind)) fail(child, `unsupported child of ${parent.kind}`);
      return wire(child);
    });

  const action = (
    target: RenderNode,
    selection?: Pick<MessageAction, "values" | "minValues" | "maxValues">,
  ): string => {
    const name = required(target, "action");
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(name))
      fail(target, "action must contain 1–32 letters, numbers, underscores, or hyphens");
    if (actions.has(name)) fail(target, `duplicate action ${name}`);
    if (!options.action) fail(target, "interactive controls require a mounted view");
    actions.add(name);
    return size(
      target,
      options.action(target, {
        name,
        kind: target.kind,
        disabled: prop(target, "disabled", false),
        ...selection,
      }),
      100,
    );
  };

  const wire = (target: RenderNode): Wire => {
    if (["Divider", "Thumbnail", "File"].includes(target.kind) && visibleChildren(target).length)
      fail(target, "this component does not accept children");
    const handler = handlers.get(target.kind);
    if (!handler) fail(target, "unknown component");
    try {
      return handler(target);
    } catch (error) {
      if (error instanceof Error && !(error instanceof MessageRenderError))
        fail(target, error.message);
      throw error;
    }
  };

  const renderers = {
    Text(target: RenderNode): Wire {
      return ui.text(textChildren(target));
    },
    Container(target: RenderNode): Wire {
      const children = collect(
        target,
        new Set([...topKinds].filter((kind) => kind !== "Container")),
      );
      if (!children.every(isContainerChild)) fail(target, "invalid Container child");
      return ui.container(
        { accentColor: color(target), spoiler: prop(target, "spoiler", false) },
        ...children,
      );
    },
    Divider(target: RenderNode): Wire {
      const spacing = prop(target, "spacing", "small");
      if (spacing !== "small" && spacing !== "large")
        fail(target, "spacing must be small or large");
      return ui.divider({ spacing, line: prop(target, "line", true) });
    },
    Row(target: RenderNode): Wire {
      const children = collect(target, new Set(["Button", "LinkButton", ...selectTypes.keys()]));
      if (!children.every(isControl)) fail(target, "Row requires buttons or selects");
      return ui.row(...children);
    },
    Button(target: RenderNode): Wire {
      const style = buttonStyles.get(prop(target, "style", "primary"));
      if (!style) fail(target, "invalid button style");
      const label = size(target, raw(target), 80, true);
      const emoji = prop(target, "emoji", "");
      if (!label && !emoji) fail(target, "Button requires a label or emoji");
      return {
        type: ComponentType.Button,
        custom_id: action(target),
        style,
        label: label || undefined,
        emoji: emoji ? { name: emoji } : undefined,
        disabled: prop(target, "disabled", false),
      };
    },
    LinkButton(target: RenderNode): Wire {
      return ui.link({
        label: size(target, raw(target), 80),
        url: url(target, "href"),
        disabled: prop(target, "disabled", false),
        emoji: target.props.has("emoji") ? { name: required(target, "emoji") } : undefined,
      });
    },
    Section(target: RenderNode): Wire {
      const children = visibleChildren(target);
      const accessory = children.at(-1);
      if (!accessory || !["Thumbnail", "Button", "LinkButton"].includes(accessory.kind))
        fail(target, "Section must end with a Thumbnail or button accessory");
      const texts = children.slice(0, -1);
      if (!texts.length || texts.length > 3 || texts.some((child) => child.kind !== "Text"))
        fail(target, "Section requires 1–3 Text children before its accessory");
      const components = texts.map(wire);
      const renderedAccessory = wire(accessory);
      if (
        !components.every(
          (child): child is APITextDisplayComponent => child.type === ComponentType.TextDisplay,
        )
      )
        fail(target, "Section requires Text children");
      if (
        renderedAccessory.type !== ComponentType.Button &&
        renderedAccessory.type !== ComponentType.Thumbnail
      )
        fail(target, "Section requires a button or thumbnail accessory");
      return { type: ComponentType.Section, components, accessory: renderedAccessory };
    },
    Thumbnail(target: RenderNode): Wire {
      return ui.thumbnail(url(target, "url", true), mediaOptions(target));
    },
    MediaGallery(target: RenderNode): Wire {
      const items = visibleChildren(target).map((child) => {
        if (child.kind !== "MediaItem") fail(child, "expected MediaItem");
        if (visibleChildren(child).length) fail(child, "MediaItem does not accept children");
        try {
          return ui.media(url(child, "url", true), mediaOptions(child));
        } catch (error) {
          if (error instanceof MessageRenderError) throw error;
          return fail(child, toError(error).message);
        }
      });
      return ui.gallery(...items);
    },
    File(target: RenderNode): Wire {
      return ui.file(url(target, "url", true), { spoiler: prop(target, "spoiler", false) });
    },
    Select(target: RenderNode): Wire {
      const type = selectTypes.get(target.kind);
      if (!type) return fail(target, "unknown component");
      const min = prop(target, "minValues", 1);
      const max = prop(target, "maxValues", 1);
      if (
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 0 ||
        max < Math.max(1, min) ||
        max > 25
      )
        fail(target, "invalid select bounds");
      const choices =
        target.kind === "StringSelect"
          ? visibleChildren(target).map((child) => {
              if (child.kind !== "Option") fail(child, "StringSelect accepts Option children");
              return {
                label: size(child, raw(child), 100),
                value: size(child, required(child, "value"), 100),
                description: size(child, prop(child, "description", ""), 100, true) || undefined,
                default: prop(child, "default", false),
                emoji: child.props.has("emoji") ? { name: required(child, "emoji") } : undefined,
              };
            })
          : undefined;
      if (
        choices &&
        (!choices.length ||
          choices.length > 25 ||
          max > choices.length ||
          new Set(choices.map((choice) => choice.value)).size !== choices.length)
      )
        fail(target, "StringSelect requires 1–25 distinct options and valid bounds");
      if (!choices && visibleChildren(target).length)
        fail(target, "native selects do not accept children");
      const customId = action(target, {
        values: choices?.map((choice) => choice.value),
        minValues: min,
        maxValues: max,
      });
      const channelTypes = target.props.get("channelTypes");
      if (
        channelTypes !== undefined &&
        (!Array.isArray(channelTypes) ||
          channelTypes.some((value) => !selectableChannels.has(value)))
      )
        fail(target, "invalid channelTypes");
      return {
        type,
        custom_id: customId,
        options: choices,
        placeholder: size(target, prop(target, "placeholder", ""), 150, true) || undefined,
        min_values: min,
        max_values: max,
        disabled: prop(target, "disabled", false),
        channel_types:
          target.kind === "ChannelSelect" && Array.isArray(channelTypes)
            ? channelTypes.map(Number)
            : undefined,
      };
    },
  };

  const handlers = new Map<string, (node: RenderNode) => Wire>([
    ["Text", renderers.Text],
    ["Container", renderers.Container],
    ["Divider", renderers.Divider],
    ["Row", renderers.Row],
    ["Button", renderers.Button],
    ["LinkButton", renderers.LinkButton],
    ["Section", renderers.Section],
    ["Thumbnail", renderers.Thumbnail],
    ["MediaGallery", renderers.MediaGallery],
    ["File", renderers.File],
    ["StringSelect", renderers.Select],
    ["UserSelect", renderers.Select],
    ["RoleSelect", renderers.Select],
    ["ChannelSelect", renderers.Select],
    ["MentionableSelect", renderers.Select],
  ]);

  const components = collect(message, topKinds);
  if (!components.every(isMessageChild)) fail(message, "invalid Message child");
  const files = message.props.get("files");
  if (files !== undefined && !Array.isArray(files)) fail(message, "files must be an array");

  let payload;
  try {
    payload = ui.message(...components);
  } catch (error) {
    return fail(message, toError(error).message);
  }
  return { ...payload, allowedMentions: allowedMentions(message), files };
}
