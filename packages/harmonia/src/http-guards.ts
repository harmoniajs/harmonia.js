import { checksOf, guardResult, runChecks, type Denial, type GuardAllow } from "./guard-checks.js";
import type { MessageContext, SlashContext, UserContext } from "./http-commands.js";
import type { ComponentContext } from "./http-components.js";
import type { HandlerContext } from "./http-handlers.js";
import type { EphemeralReply, HttpReply } from "./http-replies.js";

export { allow, type GuardAllow } from "./guard-checks.js";

/** A result that stops the handler. Create one with {@link deny}. */
export type GuardDeny = Denial<HttpReply | EphemeralReply>;

/** What a guard returns. */
export type GuardResult<Extension extends object> = GuardAllow<Extension> | GuardDeny;

/**
 * A check that runs before a handler. Any function of this shape works as a guard.
 *
 * @typeParam Context - What the check receives.
 * @typeParam Extension - The values it adds to the handler's `guards`.
 */
export type GuardCheck<Context, Extension extends object = object> = (
  context: Context,
) => GuardResult<Extension> | Promise<GuardResult<Extension>>;

/**
 * A guard that more checks can be added to. Create one with {@link guard}.
 *
 * @typeParam Context - What the guard receives.
 * @typeParam Extension - The values it adds to the handler's `guards`.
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
   * const smallAudio = hasAudio.and(({ guards }) =>
   *   guards.audio.size < 25_000_000 ? allow() : deny(ephemeral("That file is too large.")),
   * );
   * ```
   */
  and<Next extends object>(
    next: GuardCheck<Context & { guards: Extension }, Next>,
  ): HttpGuard<Context, Extension & Next>;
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
   * const hasAudio = guard.message(({ target }) => {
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
  const check = (context: Context) => runChecks(checks, context) as Promise<GuardResult<Extension>>;
  return Object.assign(check, {
    checks,
    and: <Next extends object>(next: GuardCheck<Context & { guards: Extension }, Next>) =>
      chain<Context, Extension & Next>([...checks, ...checksOf(next)]),
  });
}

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

/** The values a list of guards adds to the handler's `guards`. */
export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

/** What a handler gets from its guards. */
export interface GuardedContext<Guards> {
  /** The values from the handler's own guards. */
  guards: GuardExtensions<Guards>;
}
