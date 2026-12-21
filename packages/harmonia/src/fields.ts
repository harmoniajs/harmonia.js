import {
  ComponentType,
  TextInputStyle,
  type APIActionRowComponent,
  type APITextInputComponent,
} from "discord-api-types/v10";
import type { ModalSubmitInteraction } from "discord.js";

/** A text input's settings. */
export interface FieldData {
  readonly customId?: string;
  readonly label: string;
  readonly style: TextInputStyle;
  readonly required: boolean;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly placeholder?: string;
  readonly value?: string;
}

/** Settings for `field.text()` and `field.paragraph()`. */
export interface FieldConfig {
  /**
   * The input's ID in Discord.
   *
   * @defaultValue The field's key in `fields`.
   */
  readonly customId?: string;
  /** The shortest text allowed. */
  readonly minLength?: number;
  /** The longest text allowed, up to 4,000 characters. */
  readonly maxLength?: number;
  /** A hint shown while the input is empty. */
  readonly placeholder?: string;
  /** Text to fill in when the modal opens. */
  readonly value?: string;
}

/** The value a handler receives for a field. */
export type FieldValue<Descriptor> =
  Descriptor extends FieldDescriptor<infer Value> ? Value : never;

/** The values a handler receives for a modal's fields. */
export type FieldValues<Descriptors extends FieldMap> = {
  [Key in keyof Descriptors]: FieldValue<Descriptors[Key]>;
};

/** A modal's fields by handler key. */
export type FieldMap = Record<
  string,
  FieldDescriptor<string> | FieldDescriptor<string | undefined>
>;

/** The values a handler receives for a modal's fields. */
export type InferFields<Fields extends FieldMap> = FieldValues<Fields>;

/**
 * A text input in a modal. Create one with {@link field}.
 *
 * @typeParam Value - What the handler receives.
 */
export class FieldDescriptor<Value> {
  /** The input's settings. */
  readonly data: FieldData;
  /** Whether the user has to fill it in. */
  readonly required: boolean;

  constructor(data: FieldData, required = true) {
    this.data = data;
    this.required = required;
  }

  /**
   * Lets the user leave the input empty.
   *
   * @returns A copy whose value is `undefined` when empty.
   */
  optional(): FieldDescriptor<Value | undefined> {
    return new FieldDescriptor({ ...this.data, required: false }, false);
  }

  /**
   * Converts the field to Discord's text input format.
   *
   * @param fallbackCustomId - The ID to use if the settings don't have one.
   * @returns The text input.
   * @throws Error if there is no ID.
   */
  toJSON(fallbackCustomId?: string): APITextInputComponent {
    const customId = this.fieldId(fallbackCustomId);
    const component: APITextInputComponent = {
      type: ComponentType.TextInput,
      custom_id: customId,
      label: this.data.label,
      style: this.data.style,
      required: this.data.required,
    };
    if (this.data.minLength !== undefined) component.min_length = this.data.minLength;
    if (this.data.maxLength !== undefined) component.max_length = this.data.maxLength;
    if (this.data.placeholder !== undefined) component.placeholder = this.data.placeholder;
    if (this.data.value !== undefined) component.value = this.data.value;
    return component;
  }

  /**
   * Converts the field to a text input in an action row.
   *
   * @param fallbackCustomId - The ID to use if the settings don't have one.
   * @returns The action row.
   * @throws Error if there is no ID.
   */
  toRow(fallbackCustomId?: string): APIActionRowComponent<APITextInputComponent> {
    return {
      type: ComponentType.ActionRow,
      components: [this.toJSON(fallbackCustomId)],
    };
  }

  /**
   * Reads the field from a submitted modal. Harmonia calls this before `run`.
   *
   * @param interaction - The modal submission.
   * @param fallbackCustomId - The ID to use if the settings don't have one.
   * @returns The text, or `undefined` if an optional input is empty.
   */
  extract(interaction: ModalSubmitInteraction, fallbackCustomId?: string): Value {
    const value = interaction.fields.getTextInputValue(this.fieldId(fallbackCustomId));
    return this.parse(value);
  }

  /**
   * Turns submitted text into the field's value.
   *
   * @param value - The submitted text.
   * @returns The text, or `undefined` if an optional input is empty.
   */
  parse(value: string): Value {
    if (!this.required && value.length === 0) {
      return undefined as Value;
    }
    return value as Value;
  }

  private fieldId(fallbackCustomId?: string): string {
    const customId = this.data.customId ?? fallbackCustomId;
    if (!customId) throw new Error("Field custom ID is required for serialization and extraction");
    return customId;
  }
}

function createField(
  style: TextInputStyle,
  label: string,
  config: FieldConfig,
): FieldDescriptor<string> {
  return new FieldDescriptor({
    style,
    label,
    required: true,
    ...config,
  });
}

/**
 * Defines a modal's text inputs. They're required unless you call `.optional()`.
 *
 * @example
 * ```ts
 * fields: {
 *   title: field.text("Title", { maxLength: 100 }),
 *   details: field.paragraph("What happened?").optional(),
 * }
 * ```
 */
export const field = {
  /**
   * Defines a single-line text input.
   *
   * @param label - The text above the input.
   * @param config - Length limits, a placeholder and initial text.
   * @returns A field whose value is a `string`.
   */
  text(label: string, config: FieldConfig = {}): FieldDescriptor<string> {
    return createField(TextInputStyle.Short, label, config);
  },

  /**
   * Defines a multi-line text input.
   *
   * @param label - The text above the input.
   * @param config - Length limits, a placeholder and initial text.
   * @returns A field whose value is a `string`.
   */
  paragraph(label: string, config: FieldConfig = {}): FieldDescriptor<string> {
    return createField(TextInputStyle.Paragraph, label, config);
  },
} as const;
