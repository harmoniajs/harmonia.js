import type { RepliableInteraction } from "discord.js";

import type { ResponseValue, WrappedResponse } from "./responses.js";

const guardResult = Symbol("harmonia.guard-result");

export interface GuardBaseContext {
  interaction: RepliableInteraction;
}

export type GuardContext<Previous extends object = object> = GuardBaseContext &
  Previous & {
    allow<Extension extends object>(extension?: Extension): GuardAllow<Extension>;
    deny(response?: Exclude<ResponseValue, void> | WrappedResponse): GuardDeny;
  };

export interface GuardAllow<Extension extends object> {
  readonly [guardResult]: "allow";
  readonly extension: Extension;
}

export interface GuardDeny {
  readonly [guardResult]: "deny";
  readonly response?: Exclude<ResponseValue, void> | WrappedResponse;
}

interface GuardExtensionData {}

export type GuardCallback<Previous extends object, Extension extends object> = (
  context: GuardContext<Previous>,
) => GuardAllow<Extension> | GuardDeny | Promise<GuardAllow<Extension> | GuardDeny>;

export class Guard<Extension extends object, Previous extends object = object> {
  readonly callback: GuardCallback<Previous, Extension>;

  constructor(callback: GuardCallback<Previous, Extension>) {
    this.callback = callback;
  }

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

export type AnyGuard = Guard<object, object>;

export type GuardExtension<Value> =
  Value extends Guard<infer Extension, object> ? Extension : object;

export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;

export function guard<Extension extends object>(
  callback: GuardCallback<object, Extension>,
): Guard<Extension> {
  return new Guard(callback);
}

export function allow(): GuardAllow<Record<never, never>>;
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: GuardExtensionData = {}): GuardAllow<GuardExtensionData> {
  return {
    [guardResult]: "allow",
    extension,
  };
}

export function deny(response?: Exclude<ResponseValue, void> | WrappedResponse): GuardDeny {
  return { [guardResult]: "deny", response };
}

export function isGuardDenied<Extension extends object>(
  result: GuardAllow<Extension> | GuardDeny,
): result is GuardDeny {
  return result[guardResult] === "deny";
}
