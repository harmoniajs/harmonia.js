import type { MessageContext, SlashContext, UserContext } from "./http-commands.js";
import type { ComponentContext } from "./http-components.js";
import type { HandlerContext } from "./http-handlers.js";
import type { EphemeralReply, HttpReply } from "./http-replies.js";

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
 * @param extension - The values to add.
 * @returns The result, for a guard to return.
 */
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: Record<never, never> = {}): GuardAllow<Record<never, never>> {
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

function chainable<Context, Extension extends object>(
  check: GuardCheck<Context, Extension>,
): HttpGuard<Context, Extension> {
  return Object.assign((context: Context) => check(context), {
    and<Next extends object>(next: GuardCheck<Context & Extension, Next>) {
      return chainable(async (context: Context): Promise<GuardResult<Extension & Next>> => {
        const first = await check(context);
        if (first[guardResult] === "deny") return first;
        const second = await next({ ...context, ...first.extension });
        if (second[guardResult] === "deny") return second;
        return allow({ ...first.extension, ...second.extension });
      });
    },
  });
}

/** Defines a check to share between commands, components or modules. */
export const guard: GuardFactory = Object.assign(
  <Context, Extension extends object>(check: GuardCheck<Context, Extension>) => chainable(check),
  { message: chainable, user: chainable, slash: chainable, component: chainable },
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

export async function runGuards<Context>(
  guards: readonly GuardCheck<Context>[] | undefined,
  context: Context,
): Promise<GuardResult<object>> {
  let extension = {};
  for (const check of guards ?? []) {
    const result = await check({ ...context, ...extension });
    if (isDenied(result)) return result;
    extension = { ...extension, ...result.extension };
  }
  return allow(extension);
}

export function isDenied<Extension extends object>(
  result: GuardResult<Extension>,
): result is GuardDeny {
  return result[guardResult] === "deny";
}
