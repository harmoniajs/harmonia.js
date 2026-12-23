import { ComponentType } from "discord-api-types/v10";

/** What a user enters, by the ID of the field. A string goes in a text input. */
export type Submission = Record<
  string,
  string | { type: ComponentType; value?: unknown; values?: string[] }
>;

/** The components that Discord sends for a submitted modal. */
export const submitted = (fields: Submission) =>
  Object.entries(fields).map(([custom_id, field]) => ({
    type: ComponentType.Label,
    component:
      typeof field === "string"
        ? { type: ComponentType.TextInput, custom_id, value: field }
        : { ...field, custom_id },
  }));
