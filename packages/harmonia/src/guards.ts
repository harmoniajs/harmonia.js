import type { RepliableInteraction } from "discord.js";

import type { GuardValues } from "./internal/guard-values.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";

const guardResult = Symbol("harmonia.guard-result");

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
export type GuardContext<Previous extends object = object> = GuardBaseContext &
  Previous & {
    /** Runs the handler, with these values added to its context. */
    allow<Extension extends GuardValues = object>(extension?: Extension): GuardAllow<Extension>;
    /** Stops the handler and sends a reply. */
    deny(response: ResponseValue | WrappedResponse): GuardDeny;
  };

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
  readonly response: ResponseValue | WrappedResponse;
}

/** A guard's check. */
export type GuardCallback<Previous extends object, Extension extends object> = (
  context: GuardContext<Previous>,
) => GuardAllow<Extension> | GuardDeny | Promise<GuardAllow<Extension> | GuardDeny>;

/**
 * A check that runs before handlers. Create one with {@link guard}.
 *
 * @typeParam Extension - The values it adds to the handler's context.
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
   * const inServerWithOwner = inServer.and(async ({ guild, allow }) =>
   *   allow({ owner: await guild.fetchOwner() }),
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

/** The values a guard adds to the handler's context. */
export type GuardExtension<Value> =
  Value extends Guard<infer Extension, object> ? Extension : object;

/** The values a list of guards adds to the handler's context. */
export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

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
export function allow<Extension extends GuardValues>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: object = {}): GuardAllow<object> {
  return {
    [guardResult]: "allow",
    extension,
  };
}

/**
 * Stops the handler.
 *
 * @param response - The reply to send.
 * @returns The result, for a guard to return.
 */
export function deny(response: ResponseValue | WrappedResponse): GuardDeny {
  return { [guardResult]: "deny", response };
}

export function isGuardDenied<Extension extends object>(
  result: GuardAllow<Extension> | GuardDeny,
): result is GuardDeny {
  return result[guardResult] === "deny";
}
