import type { MessageContext, SlashContext, UserContext } from "./http.js";
import type { ComponentContext } from "./http-components.js";
import type { HandlerContext } from "./http-handlers.js";
import type { EphemeralReply, HttpReply } from "./http-replies.js";

const guardResult = Symbol("harmonia.http.guard-result");

/** A guard result that lets the command run. Create one with {@link allow}. */
export interface GuardAllow<Extension extends object> {
  readonly [guardResult]: "allow";
  readonly extension: Extension;
}

/** A guard result that stops the command. Create one with {@link deny}. */
export interface GuardDeny {
  readonly [guardResult]: "deny";
  readonly reply: HttpReply | EphemeralReply;
}

/** What a guard returns. */
export type GuardResult<Extension extends object> = GuardAllow<Extension> | GuardDeny;

/**
 * A check that runs before the interaction is acknowledged.
 *
 * @typeParam Context - The context the check reads.
 * @typeParam Extension - The fields the check adds to `run`'s context.
 */
export type GuardCheck<Context, Extension extends object = object> = (
  context: Context,
) => GuardResult<Extension> | Promise<GuardResult<Extension>>;

/**
 * A guard from {@link guard}, which can chain further checks.
 *
 * @typeParam Context - The context the guard reads.
 * @typeParam Extension - The fields the guard adds to `run`'s context.
 */
export interface HttpGuard<Context, Extension extends object = object> extends GuardCheck<
  Context,
  Extension
> {
  /**
   * Chains a check that runs after this guard allows the command.
   *
   * @param next - The check. Its context includes this guard's fields.
   * @returns A guard that runs both checks and adds the fields of both.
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

/** Lets the command run. */
export function allow(): GuardAllow<Record<never, never>>;
/**
 * Lets the command run and adds fields to `run`'s context.
 *
 * @param extension - The fields to add.
 */
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: Record<never, never> = {}): GuardAllow<Record<never, never>> {
  return { [guardResult]: "allow", extension };
}

/**
 * Stops the command and sends a reply instead.
 *
 * @param reply - The reply to send. Wrap it in {@link ephemeral} to send it privately.
 */
export function deny(reply: HttpReply | EphemeralReply): GuardDeny {
  return { [guardResult]: "deny", reply };
}

/** The type of {@link guard}. */
export interface GuardFactory {
  /**
   * Defines a guard for any handler or module.
   *
   * @param check - The check. Its context has `env` and `interaction`.
   */
  <Extension extends object>(
    check: GuardCheck<HandlerContext, Extension>,
  ): HttpGuard<HandlerContext, Extension>;
  /**
   * Defines a guard for message commands.
   *
   * @param check - The check. Its context's `target` is the message.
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
   * @param check - The check. Its context's `target` is the user.
   */
  user<Extension extends object>(
    check: GuardCheck<UserContext, Extension>,
  ): HttpGuard<UserContext, Extension>;
  /**
   * Defines a guard for slash commands.
   *
   * @param check - The check. Its context's `options` are Discord's option payloads.
   */
  slash<Extension extends object>(
    check: GuardCheck<SlashContext, Extension>,
  ): HttpGuard<SlashContext, Extension>;
  /**
   * Defines a guard for buttons, select menus and modals.
   *
   * @param check - The check. Its context has `env` and `interaction`.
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

/** Defines guards that several commands or components can share. */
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

/** The fields that `Guards` add to `run`'s context. */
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
