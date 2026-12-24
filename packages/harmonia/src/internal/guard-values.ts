/** The names that handlers already use. */
type TakenName =
  | "interaction"
  | "options"
  | "target"
  | "values"
  | "fields"
  | "state"
  | "make"
  | "open"
  | "mount";

/** What a guard can add. `More` is for names that only one runtime uses. */
export type GuardValues<More extends string = never> = object & {
  readonly [Name in TakenName | More]?: never;
};

/** Adds a guard's values to those of the guards before it. Throws if a name is taken. */
export function addValues(context: object, values: object, added: object) {
  for (const name of Object.keys(added))
    if (Object.hasOwn(context, name) || Object.hasOwn(values, name))
      throw new Error(`A guard added \`${name}\`, but the handler already has one`);
  return { ...values, ...added };
}
