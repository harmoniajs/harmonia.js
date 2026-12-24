import { ComponentType, type APIMessage, type APIMessageComponent } from "discord-api-types/v10";
import { findNamed, type ComponentSettings } from "./test-input.js";

/** What Discord shows on a menu without a placeholder. */
const defaultPlaceholder = "Make a selection";

/** Goes through components, including those inside others. */
function* walk(components: readonly APIMessageComponent[]): Generator<APIMessageComponent> {
  for (const component of components) {
    yield component;
    if ("components" in component) yield* walk(component.components);
    if ("accessory" in component) yield* walk([component.accessory]);
  }
}

/** What a message says, in its content or its text displays. */
export function textOf({ content, components = [] }: APIMessage) {
  const texts = [...walk(components)].flatMap((component) =>
    component.type === ComponentType.TextDisplay ? [component.content] : [],
  );
  return content || texts.join("\n");
}

/** What someone sees on a button or select menu. */
function nameOf(component: APIMessageComponent) {
  if ("label" in component && component.label) return component.label;
  if ("emoji" in component && component.emoji?.name) return component.emoji.name;
  return "placeholder" in component && component.placeholder
    ? component.placeholder
    : defaultPlaceholder;
}

/** Finds the button or select menu that someone means, if they can use it. */
export function findComponent(
  kind: "button" | "menu",
  { components = [] }: APIMessage,
  name: string,
  index?: number,
): ComponentSettings {
  const all = [...walk(components)].flatMap((component) => {
    if (!("custom_id" in component)) return [];
    const isButton = component.type === ComponentType.Button;
    if (isButton !== (kind === "button")) return [];
    return [{ name: nameOf(component), component }];
  });
  findNamed(kind, name, all);
  const matches = all.filter((entry) => entry.name === name);
  const found = matches.length === 1 ? matches[0] : matches[index ?? -1];
  if (!found)
    throw new Error(`There are ${matches.length} "${name}" ${kind}s. Set \`index\` to pick one`);
  if (found.component.disabled) throw new Error(`The "${name}" ${kind} is disabled`);
  return found.component;
}
