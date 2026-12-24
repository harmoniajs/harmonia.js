/** Marks a guard's result. */
export const guardResult = Symbol("harmonia.guard-result");

/** A result that lets the handler run. Create one with {@link allow}. */
export interface GuardAllow<Extension extends object> {
  readonly [guardResult]: "allow";
  /** The values added to the handler's `guards`. */
  readonly extension: Extension;
}

/** A result that stops the handler. */
export interface Denial<Reply> {
  readonly [guardResult]: "deny";
  /** The reply to send. */
  readonly reply: Reply;
}

type Result<Reply> = GuardAllow<object> | Denial<Reply>;
type Check<Reply> = (context: any) => Result<Reply> | Promise<Result<Reply>>;
/** One check, or the checks that `.and()` chained. */
type AnyGuard<Reply> = Check<Reply> | { readonly checks: readonly Check<Reply>[] };

/**
 * Lets the handler run.
 *
 * @returns The result, for a guard to return.
 */
export function allow(): GuardAllow<Record<never, never>>;
/**
 * Lets the handler run and gives it values, in `guards`.
 *
 * @param extension - The values. A handler's guards can't add the same name twice.
 * @returns The result, for a guard to return.
 */
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: object = {}): GuardAllow<object> {
  return { [guardResult]: "allow", extension };
}

export function isDenied<Reply>(result: Result<Reply>): result is Denial<Reply> {
  return result[guardResult] === "deny";
}

export function checksOf<Reply>(guard: AnyGuard<Reply>): readonly Check<Reply>[] {
  return "checks" in guard ? guard.checks : [guard];
}

/**
 * Runs checks in order, except for those that already ran.
 *
 * @returns The first denial, or the values that the checks add.
 */
export async function runChecks<Reply>(
  checks: readonly Check<Reply>[],
  context: object,
  ran = new Map<Check<Reply>, object>(),
): Promise<Result<Reply>> {
  let guards = {};
  for (const check of new Set(checks)) {
    let added = ran.get(check);
    if (!added) {
      const result = await check({ ...context, guards });
      if (isDenied(result)) return result;
      added = result.extension;
      ran.set(check, added);
    }
    for (const name of Object.keys(added))
      if (Object.hasOwn(guards, name)) throw new Error(`Another guard already added \`${name}\``);
    guards = { ...guards, ...added };
  }
  return allow(guards);
}

/**
 * Runs the app's and the module's guards, then the handler's own.
 *
 * @returns The first denial, or the values for `run`. Those are only from the handler's own guards,
 * because `run` has no types for the others.
 */
export async function runGuards<Reply>(
  shared: readonly AnyGuard<Reply>[],
  own: readonly AnyGuard<Reply>[],
  context: object,
): Promise<Result<Reply>> {
  const ran = new Map<Check<Reply>, object>();
  for (const guard of shared) {
    const result = await runChecks(checksOf(guard), context, ran);
    if (isDenied(result)) return result;
  }
  return runChecks(own.flatMap(checksOf), context, ran);
}
