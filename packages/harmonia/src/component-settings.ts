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

/** What creating a component takes as `state`: the schema's input. */
export type ComponentStateInput<Schema extends StandardSchemaV1 | undefined> =
  Schema extends StandardSchemaV1 ? { state: SchemaInput<Schema> } : { state?: never };

/** Who can use a button or select menu. */
export type ComponentOwner =
  | {
      /**
       * The only user who can use it.
       *
       * @defaultValue The user who gets the reply. In a message from `bot` or `api`, everyone can.
       */
      ownerId?: string;
      shared?: never;
    }
  | {
      ownerId?: never;
      /** Lets everyone use it. */
      shared?: true;
    };

export interface ComponentOwnership {
  ownerId?: string;
  shared: boolean;
}

/** How a button looks. It needs a label, an emoji or both. */
export interface ButtonOptions {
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

/** What creating a button takes. */
export type ButtonInput<Schema extends StandardSchemaV1 | undefined> = ButtonOptions &
  ComponentStateInput<Schema> &
  ComponentOwner;

/** Settings for one select menu. */
export interface SelectOptions {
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

/** What creating a menu of users, roles or channels takes. */
export type SelectInput<Schema extends StandardSchemaV1 | undefined> = SelectOptions &
  ComponentStateInput<Schema> &
  ComponentOwner;

/** What creating a menu of your own items takes. */
export type StringSelectInput<Schema extends StandardSchemaV1 | undefined> = SelectInput<Schema> & {
  /** The menu's 1 to 25 items. */
  options: readonly StringSelectChoice[];
};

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

/**
 * The type of a definition that creates components when it's called. It comes from a method, so that
 * one with any state fits where the state's type doesn't matter.
 */
export type Create<Options extends object, Data> = {
  create(...options: OptionalArguments<Options>): Data;
}["create"];

export function validateResponsePolicy(definition: {
  update?: boolean;
  ephemeral?: boolean;
}): void {
  if (definition.update && definition.ephemeral) {
    throw new Error("update: true cannot be combined with ephemeral: true");
  }
}
