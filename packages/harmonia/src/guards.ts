import type { RepliableInteraction } from "discord.js";

import { guardResult, type Denial, type GuardAllow } from "./guard-checks.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";

export { allow } from "./guard-checks.js";

/** What every guard receives. */
export interface GuardBaseContext {
  /** The Discord.js interaction. */
  interaction: RepliableInteraction;
}

/**
 * What a guard's callback receives.
 *
 * @typeParam Previous - Values from the guards before it.
 */
export interface GuardContext<Previous extends object = object> extends GuardBaseContext {
  /** The values from the checks before it in `.and()`. */
  guards: Previous;
  /** Runs the handler, with these values added to its `guards`. */
  allow<Extension extends object>(extension?: Extension): GuardAllow<Extension>;
  /** Stops the handler and sends a reply. */
  deny(reply: ResponseValue | WrappedResponse): GuardDeny;
}

/** A result that stops the handler. Create one with {@link deny}. */
export type GuardDeny = Denial<ResponseValue | WrappedResponse>;

/** A guard's check. */
export type GuardCallback<Previous extends object, Extension extends object> = (
  context: GuardContext<Previous>,
) => GuardAllow<Extension> | GuardDeny | Promise<GuardAllow<Extension> | GuardDeny>;

/**
 * A check that runs before handlers. Create one with {@link guard}.
 *
 * @typeParam Extension - The values it adds to the handler's `guards`.
 * @typeParam Previous - The values it needs from guards before it.
 */
export class Guard<Extension extends object, Previous extends object = object> {
  /** Only exists in types. */
  declare readonly types?: (previous: Previous) => Extension;
  /** The check, after the ones it was added to with `.and()`. Each runs once per interaction. */
  readonly checks: readonly GuardCallback<any, object>[];

  constructor(...checks: GuardCallback<any, object>[]) {
    this.checks = checks;
  }

  /**
   * Adds a check that can read this guard's values.
   *
   * @param callback - The next check. It only runs if this guard allows the interaction.
   * @returns A guard that runs both checks and adds the values of both.
   *
   * @example
   * ```ts
   * const inServerWithOwner = inServer.and(async ({ guards, allow }) =>
   *   allow({ owner: await guards.guild.fetchOwner() }),
   * );
   * ```
   */
  and<Next extends object>(
    callback: GuardCallback<Previous & Extension, Next>,
  ): Guard<Extension & Next, Previous> {
    return new Guard(...this.checks, callback);
  }
}

/** Any guard, whatever values it adds. */
export type AnyGuard = Guard<object, object>;

/** The values a guard adds to the handler's `guards`. */
export type GuardExtension<Value> =
  Value extends Guard<infer Extension, object> ? Extension : object;

/** The values a list of guards adds to the handler's `guards`. */
export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

/** What a handler gets from its guards. */
export interface GuardedContext<Guards> {
  /** The values from the handler's own guards. */
  guards: GuardExtensions<Guards>;
}

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;

/**
 * Defines a check that runs before a command or component.
 *
 * @param callback - Returns `allow()` to run the handler or `deny()` to stop it.
 * @returns The guard, for `guards` on a command, component or module.
 *
 * @example
 * ```ts
 * const ownerOnly = guard(({ interaction, allow, deny }) =>
 *   interaction.user.id === ownerId ? allow() : deny(ephemeral("Only the owner can do this.")),
 * );
 * ```
 */
export function guard<Extension extends object>(
  callback: GuardCallback<object, Extension>,
): Guard<Extension> {
  return new Guard(callback);
}

/**
 * Stops the handler.
 *
 * @param reply - The reply to send.
 * @returns The result, for a guard to return.
 */
export function deny(reply: ResponseValue | WrappedResponse): GuardDeny {
  return { [guardResult]: "deny", reply };
}
