import { componentId, newToken } from "./component-state.js";

/** How long people have to submit a command's modal, in milliseconds. */
export const formLifetime = 60 * 60_000;

/** Identifies the modal of a command. */
export const formId = (token: string) => `${componentId(token)}:form`;

export const formToken = (customId: string) => /^h:([a-f0-9]{32}):form$/.exec(customId)?.[1];

export type Forms<Command> = ReturnType<typeof createForms<Command>>;

/** Remembers how a command was used while its modal is open. */
export function createForms<Command>() {
  const forms = new Map<string, { command: Command; expiresAt: number }>();

  return {
    keep(command: Command) {
      const now = Date.now();
      // The oldest ones come first.
      for (const [token, { expiresAt }] of forms) {
        if (expiresAt > now) break;
        forms.delete(token);
      }
      const token = newToken();
      forms.set(token, { command, expiresAt: now + formLifetime });
      return token;
    },
    find: (token: string) => forms.get(token)?.command,
  };
}
