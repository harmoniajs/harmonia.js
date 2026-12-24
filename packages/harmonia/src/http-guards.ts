import type { MessageContext, SlashContext, UserContext } from "./http-commands.js";
import type { ComponentContext } from "./http-components.js";
import type { HandlerContext } from "./http-handlers.js";
import type { EphemeralReply, HttpReply } from "./http-replies.js";
import { addValues, type GuardValues } from "./internal/guard-values.js";

const guardResult = Symbol("harmonia.http.guard-result");

/** A result that lets the handler run. Create one with {@link allow}. */
export interface GuardAllow<Extension extends object> {
  readonly [guardResult]: "allow";
  /** The values added to the handler's context. */
  readonly extension: Extension;
}

/** A result that stops the handler. Create one with {@link deny}. */
export interface GuardDeny {
  readonly [guardResult]: "deny";
  /** The reply to send. */
  readonly reply: HttpReply | EphemeralReply;
}

/** What a guard returns. */
export type GuardResult<Extension extends object> = GuardAllow<Extension> | GuardDeny;

/**
 * A check that runs before a handler. Any function of this shape works as a guard.
 *
 * @typeParam Context - What the check receives.
 * @typeParam Extension - The values it adds to the handler's context.
 */
export type GuardCheck<Context, Extension extends object = object> = (
  context: Context,
) => GuardResult<Extension> | Promise<GuardResult<Extension>>;

/**
 * A guard that more checks can be added to. Create one with {@link guard}.
 *
 * @typeParam Context - What the guard receives.
 * @typeParam Extension - The values it adds to the handler's context.
 */
export interface HttpGuard<Context, Extension extends object = object> extends GuardCheck<
  Context,
  Extension
> {
  /** The check, after the ones it was added to with `.and()`. Each runs once per interaction. */
  readonly checks: readonly GuardCheck<any>[];
  /**
   * Adds a check that can read this guard's values.
   *
   * @param next - The next check. It only runs if this guard allows the interaction.
   * @returns A guard that runs both checks and adds the values of both.
   *
   * @example
   * ```ts
   * const smallAudio = audio.and(({ audio }) =>
   *   audio.size < 25_000_000 ? allow() : deny(ephemeral("That file is too large.")),
   * );
   * ```
   */
  and<Next extends object>(
    next: GuardCheck<Context & Extension, Next>,
  ): HttpGuard<Context, Extension & Next>;
}

/**
 * Lets the handler run.
 *
 * @returns The result, for a guard to return.
 */
export function allow(): GuardAllow<Record<never, never>>;
/**
 * Lets the handler run and adds values to its context.
 *
 * @param extension - The values to add. They can't use a name that handlers already have, such as
 * `options`, or that another guard adds.
 * @returns The result, for a guard to return.
 */
export function allow<Extension extends GuardValues<"env">>(
  extension: Extension,
): GuardAllow<Extension>;
export function allow(extension: object = {}): GuardAllow<object> {
  return { [guardResult]: "allow", extension };
}

/**
 * Stops the handler and replies right away, even if the handler sets `defer`.
 *
 * @param reply - The reply. Wrap it in `ephemeral()` to send it privately.
 * @returns The result, for a guard to return.
 */
export function deny(reply: HttpReply | EphemeralReply): GuardDeny {
  return { [guardResult]: "deny", reply };
}

/** The type of {@link guard}. */
export interface GuardFactory {
  /**
   * Defines a guard for any command, component or module.
   *
   * @param check - Returns `allow()` to run the handler or `deny()` to stop it.
   * @returns The guard.
   */
  <Extension extends object>(
    check: GuardCheck<HandlerContext, Extension>,
  ): HttpGuard<HandlerContext, Extension>;
  /**
   * Defines a guard for message commands.
   *
   * @param check - The check. `target` is the selected message.
   * @returns The guard.
   *
   * @example
   * ```ts
   * const audio = guard.message(({ target }) => {
   *   const file = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
   *   return file ? allow({ audio: file }) : deny(ephemeral("Pick a voice message."));
   * });
   * ```
   */
  message<Extension extends object>(
    check: GuardCheck<MessageContext, Extension>,
  ): HttpGuard<MessageContext, Extension>;
  /**
   * Defines a guard for user commands.
   *
   * @param check - The check. `target` is the selected user.
   * @returns The guard.
   */
  user<Extension extends object>(
    check: GuardCheck<UserContext, Extension>,
  ): HttpGuard<UserContext, Extension>;
  /**
   * Defines a guard for slash commands.
   *
   * @param check - The check. `options` has the values by key, without their types.
   * @returns The guard.
   */
  slash<Extension extends object>(
    check: GuardCheck<SlashContext, Extension>,
  ): HttpGuard<SlashContext, Extension>;
  /**
   * Defines a guard for buttons, select menus and modals.
   *
   * @param check - The check.
   * @returns The guard.
   */
  component<Extension extends object>(
    check: GuardCheck<ComponentContext, Extension>,
  ): HttpGuard<ComponentContext, Extension>;
}

function chain<Context extends object, Extension extends object>(
  checks: readonly GuardCheck<any>[],
): HttpGuard<Context, Extension> {
  const check = (context: Context) => runGuards(checks, context) as Promise<GuardResult<Extension>>;
  return Object.assign(check, {
    checks,
    and: <Next extends object>(next: GuardCheck<Context & Extension, Next>) =>
      chain<Context, Extension & Next>([...checks, ...checksOf(next)]),
  });
}

const checksOf = (guard: GuardCheck<any> & { checks?: readonly GuardCheck<any>[] }) =>
  guard.checks ?? [guard];

const define = <Context extends object, Extension extends object>(
  check: GuardCheck<Context, Extension>,
) => chain<Context, Extension>([check]);

/** Defines a check to share between commands, components or modules. */
export const guard: GuardFactory = Object.assign(
  <Context extends object, Extension extends object>(check: GuardCheck<Context, Extension>) =>
    define(check),
  { message: define, user: define, slash: define, component: define },
);

type GuardExtension<Guard> = Guard extends (context: never) => infer Result
  ? Extract<Awaited<Result>, GuardAllow<object>> extends GuardAllow<infer Extension>
    ? Extension
    : never
  : never;

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;

/** The values a list of guards adds to the handler's context. */
export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

/** Returns the first denial, or all the values that the guards add. Skips checks that already ran. */
export async function runGuards<Context extends object>(
  guards: readonly GuardCheck<Context>[],
  context: Context,
  ran = new Map<GuardCheck<any>, object>(),
): Promise<GuardResult<object>> {
  let values = {};
  for (const check of new Set(guards.flatMap(checksOf))) {
    let added = ran.get(check);
    if (!added) {
      const result = await check({ ...context, ...values });
      if (isDenied(result)) return result;
      added = result.extension;
      ran.set(check, added);
    }
    values = addValues(context, values, added);
  }
  return allow(values);
}

export function isDenied<Extension extends object>(
  result: GuardResult<Extension>,
): result is GuardDeny {
  return result[guardResult] === "deny";
}
