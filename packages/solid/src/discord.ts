import {
  ComponentType,
  RESTJSONErrorCodes,
  type APIComponentInMessageActionRow,
  type APIMessageTopLevelComponent,
} from "discord-api-types/v10";
import type { ViewClick, ViewMessage } from "harmonia.js/integrations";
import type { Action } from "./node.js";

/** A control in one revision of a view. */
export interface ControlTarget {
  view: string;
  revision: number;
  control: string;
}

export function customId({ view, revision, control }: ControlTarget): string {
  return `solid:${view}:${revision}:${control}`;
}

export function parseCustomId(value: string): ControlTarget | undefined {
  const match = /^solid:([a-f0-9]{32}):(\d+):(.+)$/.exec(value);
  if (!match) return;
  return { view: match[1]!, revision: Number(match[2]), control: match[3]! };
}

/** Whether Discord would let a user submit this. A modified client can send anything. */
export function accepts(action: Action, { componentType, values }: ViewClick): boolean {
  if (action.disabled || componentType !== action.componentType) return false;
  if (componentType === ComponentType.Button) return true;
  if (values.length < (action.minValues ?? 1) || values.length > (action.maxValues ?? 1))
    return false;
  if (new Set(values).size !== values.length) return false;
  return !action.values || values.every((value) => action.values?.includes(value));
}

/** Whether an edit failed because the message or its channel was deleted. */
export function isDeleted(error: unknown): boolean {
  const { code } = Object(error);
  return code === RESTJSONErrorCodes.UnknownMessage || code === RESTJSONErrorCodes.UnknownChannel;
}

export function controls(
  component: APIMessageTopLevelComponent,
): readonly APIComponentInMessageActionRow[] {
  switch (component.type) {
    case ComponentType.Container:
      return component.components.flatMap(controls);
    case ComponentType.ActionRow:
      return component.components;
    case ComponentType.Section:
      return component.accessory.type === ComponentType.Button ? [component.accessory] : [];
    default:
      return [];
  }
}

/** The message with its controls disabled. Its uploaded files stay attached. */
export function disabled(message: ViewMessage): ViewMessage {
  return { ...message, files: undefined, components: message.components.map(disable) };
}

function disable<T extends APIMessageTopLevelComponent>(component: T): T {
  switch (component.type) {
    case ComponentType.Container:
      return { ...component, components: component.components.map(disable) };
    case ComponentType.ActionRow:
      return {
        ...component,
        components: component.components.map((control) => ({ ...control, disabled: true })),
      };
    case ComponentType.Section:
      if (component.accessory.type === ComponentType.Button)
        return { ...component, accessory: { ...component.accessory, disabled: true } };
  }
  return component;
}
