import type { RepliableInteraction } from "discord.js";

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
    allow<Extension extends object>(extension?: Extension): GuardAllow<Extension>;
    /** Stops the handler and sends a reply. Always pass one if the interaction is deferred. */
    deny(response?: Exclude<ResponseValue, void> | WrappedResponse): GuardDeny;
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
  readonly response?: Exclude<ResponseValue, void> | WrappedResponse;
}

interface GuardExtensionData {}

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
  /** The check. */
  readonly callback: GuardCallback<Previous, Extension>;

  constructor(callback: GuardCallback<Previous, Extension>) {
    this.callback = callback;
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
    return new Guard(async (context) => {
      const first = await this.callback(context);
      if (first[guardResult] === "deny") return first;

      const second = await callback({ ...context, ...first.extension });
      if (second[guardResult] === "deny") return second;

      return allow({ ...first.extension, ...second.extension });
    });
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
 * @param extension - The values to add.
 * @returns The result, for a guard to return.
 */
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: GuardExtensionData = {}): GuardAllow<GuardExtensionData> {
  return {
    [guardResult]: "allow",
    extension,
  };
}

/**
 * Stops the handler.
 *
 * @param response - The reply to send. Always pass one if the interaction is deferred.
 * @returns The result, for a guard to return.
 */
export function deny(response?: Exclude<ResponseValue, void> | WrappedResponse): GuardDeny {
  return { [guardResult]: "deny", response };
}

export function isGuardDenied<Extension extends object>(
  result: GuardAllow<Extension> | GuardDeny,
): result is GuardDeny {
  return result[guardResult] === "deny";
}
