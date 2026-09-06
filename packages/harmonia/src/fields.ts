import {
  ComponentType,
  TextInputStyle,
  type APIActionRowComponent,
  type APITextInputComponent,
  type ModalSubmitInteraction,
} from "discord.js";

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

export interface FieldConfig {
  readonly customId?: string;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly placeholder?: string;
  readonly value?: string;
}

export type FieldValue<Descriptor> =
  Descriptor extends FieldDescriptor<infer Value> ? Value : never;

export type FieldValues<Descriptors extends FieldMap> = {
  [Key in keyof Descriptors]: FieldValue<Descriptors[Key]>;
};

export type FieldMap = Record<
  string,
  FieldDescriptor<string> | FieldDescriptor<string | undefined>
>;

export type InferFields<Fields extends FieldMap> = FieldValues<Fields>;

export class FieldDescriptor<Value> {
  readonly data: FieldData;
  readonly required: boolean;

  constructor(data: FieldData, required = true) {
    this.data = data;
    this.required = required;
  }

  optional(): FieldDescriptor<Value | undefined> {
    return new FieldDescriptor({ ...this.data, required: false }, false);
  }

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

  toRow(fallbackCustomId?: string): APIActionRowComponent<APITextInputComponent> {
    return {
      type: ComponentType.ActionRow,
      components: [this.toJSON(fallbackCustomId)],
    };
  }

  extract(interaction: ModalSubmitInteraction, fallbackCustomId?: string): Value {
    const value = interaction.fields.getTextInputValue(this.fieldId(fallbackCustomId));
    if (!this.required && value.length === 0) {
      // SAFETY: optional descriptors are the only instances that can return undefined.
      return undefined as Value;
    }
    // SAFETY: every required and non-empty optional text field has string output.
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

export const field = {
  text(label: string, config: FieldConfig = {}): FieldDescriptor<string> {
    return createField(TextInputStyle.Short, label, config);
  },

  paragraph(label: string, config: FieldConfig = {}): FieldDescriptor<string> {
    return createField(TextInputStyle.Paragraph, label, config);
  },
} as const;
