import type { ModalContent } from "./component-settings.js";
import type { FieldDescriptor, InferFields } from "./field-descriptor.js";

type AnyFields = Record<string, FieldDescriptor<any, any>>;

/** A modal without its own `run`, for the `modal` of a command or button. */
export interface ModalForm<Fields extends AnyFields | undefined = AnyFields> extends ModalContent {
  /** What the user fills in. Each key names the value in `run`'s `fields`. */
  readonly fields: Fields;
  readonly id?: never;
  readonly run?: never;
}

/**
 * What `modal()` returns if it has its own `run`. That's always the definition, but this way,
 * TypeScript can't tell that it's a function until it knows the fields. Otherwise, it would put off
 * every call of `modal()`, and an inline `modal: modal({ ... })` would leave `run` without `fields`.
 */
export type ModalResult<Fields, Definition> = [Fields] extends [AnyFields] ? Definition : undefined;

/** What `run` gets from the handler's `modal`. */
export type FormContext<Fields> = Fields extends AnyFields
  ? {
      /** What the user entered, by the keys of the modal's `fields`. */
      fields: InferFields<Fields>;
    }
  : object;

/** What `onError` gets from the handler's `modal`. */
export type FailedFormContext<Fields> = Fields extends AnyFields
  ? {
      /** What the user entered. Missing if the modal didn't open. */
      fields?: InferFields<Fields>;
    }
  : object;
