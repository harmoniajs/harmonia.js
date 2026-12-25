import type { Duration } from "./duration.js";
import type { SchemaInput, SchemaOutput, StandardSchemaV1 } from "./schema.js";

/** Milliseconds, a duration such as `"10m"` or `"7d"`, or `null` for no expiry. */
export type ComponentLifetime = Duration | null;

/** `"once"` for a component that works one time, or `"many"`. */
export type ComponentConsume = "once" | "many";

/** Blurple, grey, green or red. */
export type ButtonStyleName = "primary" | "secondary" | "success" | "danger";

/** What a handler receives as `state`: the schema's output. */
export type ComponentState<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? SchemaOutput<Schema> : undefined;

/** What `make()` and `open()` take as `state`: the schema's input. */
export type ComponentStateInput<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? { state: SchemaInput<Schema> } : { state?: never };

/** Who can use a component: one user, or everyone who sees it. */
export type DirectOwnership =
  | { ownerId: string; shared?: never }
  | { ownerId?: never; shared: true };

export interface ComponentOwnership {
  ownerId?: string;
  shared: boolean;
}

/** How a button looks. It needs a label, an emoji or both. */
export interface ButtonMakeOptions {
  /** The button's text, up to 80 characters. */
  label?: string;
  /** A Unicode emoji shown before the label. */
  emoji?: string;
  /**
   * The button's color.
   *
   * @defaultValue "secondary"
   */
  style?: ButtonStyleName;
  /**
   * Shows the button greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

export type BoundButtonMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  ButtonMakeOptions & ComponentStateInput<Schema>;

/** Settings for one select menu. */
export interface SelectMakeOptions {
  /** The text shown before anything is picked, up to 150 characters. */
  placeholder?: string;
  /**
   * The fewest items the user has to pick.
   *
   * @defaultValue 1
   */
  minValues?: number;
  /**
   * The most items the user can pick, up to 25.
   *
   * @defaultValue 1
   */
  maxValues?: number;
  /**
   * Shows the menu greyed out.
   *
   * @defaultValue false
   */
  disabled?: boolean;
}

/** An item in a string select menu. */
export interface StringSelectChoice {
  /** The text the user sees, up to 100 characters. */
  label: string;
  /** The value the handler receives, up to 100 characters. */
  value: string;
  /** Smaller text under the label, up to 100 characters. */
  description?: string;
  /** A Unicode emoji shown before the label. */
  emoji?: string;
  /** Picks the item when the menu first shows. */
  default?: boolean;
}

export type BoundStringSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  SelectMakeOptions &
    ComponentStateInput<Schema> & {
      /** The menu's 1 to 25 items. */
      options: readonly StringSelectChoice[];
    };

export type BoundNativeSelectMakeOptions<Schema extends StandardSchemaV1 | undefined> =
  SelectMakeOptions & ComponentStateInput<Schema>;

/** What a modal shows besides its fields. */
export interface ModalContent {
  /** The modal's title, up to 45 characters. */
  readonly title: string;
  /** Text above the fields. Supports Markdown. */
  readonly content?: string;
}

/** Lets a call leave out its options if none are required. */
export type OptionalArguments<Options extends object> =
  Record<never, never> extends Options ? [options?: Options] : [options: Options];

export function validateResponsePolicy(definition: {
  update?: boolean;
  ephemeral?: boolean;
}): void {
  if (definition.update && definition.ephemeral) {
    throw new Error("update: true cannot be combined with ephemeral: true");
  }
}
