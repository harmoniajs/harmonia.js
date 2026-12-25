import {
  ComponentType,
  type APIComponentInContainer,
  type APIComponentInMessageActionRow,
  type APIMediaGalleryItem,
  type APIMessageTopLevelComponent,
  type APISectionAccessoryComponent,
  type APISelectMenuOption,
  type APITextDisplayComponent,
} from "discord-api-types/v10";
import type {
  Api,
  ClickInteraction,
  InferFields,
  SubmitInteraction,
  ViewBot,
  ViewFields,
  ViewMessage,
  ViewModal,
} from "harmonia.js/integrations";
import { children, type Element } from "solid-js";

export type Wire =
  | APIMessageTopLevelComponent
  | APIComponentInMessageActionRow
  | APISectionAccessoryComponent;

interface ViewEvent {
  /** Sends and changes messages anywhere in Discord. */
  readonly bot: ViewBot;
  /** Discord's API, with a method for every request. */
  readonly api: Api;
}

/** What `onClick` and `onChange` receive. */
export interface ActionEvent extends ViewEvent {
  /** The Discord.js interaction, or Discord's payload over HTTP. Harmonia answers it for you. */
  readonly interaction: ClickInteraction;
  /** The user who clicked. */
  readonly userId: string;
  /** What the user picked in a select menu. Empty for buttons. */
  readonly values: readonly string[];
}

/** Handles a click or selection. The message updates after it returns. */
export type ActionHandler = (event: ActionEvent) => void;

/**
 * What `onSubmit` receives.
 *
 * @typeParam Fields - The modal's fields.
 */
export interface SubmitEvent<Fields extends ViewFields = ViewFields> extends ViewEvent {
  /** The Discord.js interaction, or Discord's payload over HTTP. Harmonia answers it for you. */
  readonly interaction: SubmitInteraction;
  /** The user who submitted the modal. */
  readonly userId: string;
  /** What the user entered, by the key in `fields`. */
  readonly fields: InferFields<Fields>;
}

/**
 * A modal that a button opens.
 *
 * @typeParam Fields - The modal's fields.
 */
export interface ButtonModal<Fields extends ViewFields = ViewFields> extends ViewModal {
  /** What to ask for, by key. Create them with `field` from `harmonia.js` or `harmonia.js/http`. */
  readonly fields: Fields;
  /** Handles the submitted modal. The message updates after it returns. */
  readonly onSubmit: (event: SubmitEvent<Fields>) => void;
}

/** A control, once its types no longer matter. */
export interface Action {
  readonly id?: string;
  readonly componentType: ComponentType;
  /** Missing for a button that opens a modal. */
  readonly handler?: (event: any) => void;
  readonly modal?: () => ViewModal & { onSubmit(event: any): void };
  readonly disabled: boolean;
  readonly values?: readonly string[];
  readonly minValues?: number;
  readonly maxValues?: number;
}

/** Collects the controls of one render and names their custom IDs. */
export interface Scope {
  action(node: Node, action: Action): string;
}

export class Node {
  readonly children: () => Element[];
  constructor(
    readonly kind: string,
    content?: () => Element,
    readonly text = "",
  ) {
    this.children = content ? children(content).toArray : () => [];
  }
  message?: Partial<Pick<ViewMessage, "files" | "allowedMentions">>;
  option?: (node: Node) => APISelectMenuOption;
  media?: (node: Node) => APIMediaGalleryItem;
  parent?: Node;
  /** Builds the Discord component for a component node. */
  component?: (node: Node, scope: Scope) => Wire;
  /** Builds the Markdown for a formatting node inside text. */
  markdown?: (node: Node) => string;
  /** Block formatting, such as headings and lists, starts on its own line. */
  block?: boolean;
}

export class RenderError extends Error {
  override name = "RenderError";
}

export function fail(node: Node, message: string): never {
  const path = [];
  for (let current: Node | undefined = node; current?.parent; current = current.parent)
    path.unshift(current.kind);
  throw new RenderError(path.length ? `${path.join(" > ")}: ${message}` : message);
}

/** Solid flattens fragments, accessors and control flow. Only text and our components remain. */
export function visible(node: Node): Node[] {
  const result: Node[] = [];
  for (const child of node.children()) {
    if (child == null || child === false || child === true || child === "") continue;
    if (child instanceof Object && !(child instanceof Node))
      fail(node, "expected a Discord component");
    const component = child instanceof Node ? child : new Node("#text", undefined, String(child));
    component.parent = node;
    result.push(component);
  }
  return result;
}

export function build(node: Node, scope: Scope): Wire {
  if (!node.component) return fail(node, `${describe(node)} can't go here`);
  try {
    return node.component(node, scope);
  } catch (error) {
    if (error instanceof RenderError) throw error;
    return fail(node, error instanceof Error ? error.message : String(error));
  }
}

export function describe(node: Node): string {
  return node.kind === "#text" ? `the text "${node.text.slice(0, 20)}"` : node.kind;
}

/** The node's children as plain text, without formatting. */
export function plain(node: Node): string {
  return visible(node)
    .map((child) => (child.kind === "#text" ? child.text : fail(child, "only text can go here")))
    .join("");
}

export function url(node: Node, value: string, protocols = ["http:", "https:"]): string {
  const parsed = URL.parse(value);
  if (!parsed || !protocols.includes(parsed.protocol)) {
    const allowed = protocols.map((protocol) => protocol.slice(0, -1)).join(" or ");
    fail(node, `${value} isn't a ${allowed} URL`);
  }
  return parsed.href;
}

export function isContainerChild(wire: Wire): wire is APIComponentInContainer {
  return isMessageChild(wire) && wire.type !== ComponentType.Container;
}

export function isMessageChild(wire: Wire): wire is APIMessageTopLevelComponent {
  return wire.type !== ComponentType.Thumbnail && !isControl(wire);
}

export function isTextDisplay(wire: Wire): wire is APITextDisplayComponent {
  return wire.type === ComponentType.TextDisplay;
}

export function isControl(wire: Wire): wire is APIComponentInMessageActionRow {
  return wire.type === ComponentType.Button || "custom_id" in wire;
}

export function isAccessory(wire: Wire): wire is APISectionAccessoryComponent {
  return wire.type === ComponentType.Button || wire.type === ComponentType.Thumbnail;
}
