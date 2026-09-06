import { ComponentType, type APIMessageTopLevelComponent, type Message } from "discord.js";

export function disableControls(
  components: readonly APIMessageTopLevelComponent[],
): APIMessageTopLevelComponent[] {
  return components.map((component) =>
    component.type === ComponentType.Container
      ? { ...component, components: component.components.map(disableChild) }
      : disableChild(component),
  );
}
function disableChild<Component extends APIMessageTopLevelComponent>(
  component: Component,
): Component {
  switch (component.type) {
    case ComponentType.ActionRow:
      return {
        ...component,
        components: component.components.map((control) => ({ ...control, disabled: true })),
      };
    case ComponentType.Section:
      return {
        ...component,
        accessory:
          component.accessory.type === ComponentType.Button
            ? { ...component.accessory, disabled: true }
            : component.accessory,
      };
    default:
      return component;
  }
}
export async function disableMessage(message: Message): Promise<void> {
  await message.edit({
    components: disableControls(message.components.map((component) => component.toJSON())),
    allowedMentions: { parse: [] },
  });
}
