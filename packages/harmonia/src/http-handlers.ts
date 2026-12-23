import type {
  APIApplicationCommandInteraction,
  APIComponentInMessageActionRow,
  APIMessageComponentInteraction,
  APIModalInteractionResponseCallbackData,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { OptionalArguments } from "./components.js";
import type { GuardCheck, GuardExtensions } from "./http-guards.js";
import type { HttpComponent } from "./http-components.js";
import type { EphemeralReply, HttpReply, HttpResult } from "./http-replies.js";
import type { BoundMount } from "./integrations.js";

/**
 * Sets the type of `env`. Cloudflare's generated `Env` is used by default.
 *
 * @example
 * ```ts
 * declare module "harmonia.js/http" {
 *   interface Register {
 *     env: Env;
 *   }
 * }
 * ```
 */
export interface Register {}

declare global {
  namespace Cloudflare {
    interface Env {}
  }
}

/** The type of `env`: `Register["env"]` if you set it, otherwise `Cloudflare.Env`. */
export type HttpEnv = Register extends { env: infer Env } ? Env : Cloudflare.Env;

/** Who can use a component. By default, the user whose interaction created it. */
export type HttpOwner = { ownerId?: string; shared?: never } | { ownerId?: never; shared: true };

interface Create<Kind> {
  /**
   * @param component - The definition, registered in `components`.
   * @param options - How it looks, its state if it has a schema, and `ownerId` or `shared: true` to
   * let someone else use it.
   * @returns The component.
   */
  <Options extends object, Data extends Kind>(
    component: HttpComponent<Options, Data>,
    ...options: OptionalArguments<NoInfer<Options> & HttpOwner>
  ): Promise<Data>;
}

/** What every handler and guard receives. */
export interface HandlerContext {
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Discord's interaction payload. */
  interaction:
    | APIApplicationCommandInteraction
    | APIMessageComponentInteraction
    | APIModalSubmitInteraction;
  /**
   * Creates a button or select menu. Only this user can use it, unless you pass `shared: true` or
   * an `ownerId`.
   */
  make: Create<APIComponentInMessageActionRow>;
  /** Creates a modal. Return it to show it. */
  open: Create<APIModalInteractionResponseCallbackData>;
  /** Sends a view as the reply and returns its handle. Return the handle as well. */
  mount: BoundMount;
}

/**
 * Settings that commands, buttons, select menus and modals share.
 *
 * @typeParam Result - What `run` returns. A component can return nothing, which leaves its message
 * as it is.
 */
export interface Handler<
  Context,
  Guards = readonly GuardCheck<Context>[],
  Result = HttpResult | void,
> {
  /**
   * Acknowledges the interaction after guards pass and before `run`, for work that takes over three
   * seconds.
   *
   * @defaultValue false
   */
  readonly defer?: boolean;
  /**
   * Shows replies only to the user.
   *
   * @defaultValue false
   */
  readonly ephemeral?: boolean;
  /** Checks that run in order before `run`, after the module's guards. */
  readonly guards?: Guards;
  /** Handles the interaction and returns the reply. */
  run(context: Context & GuardExtensions<Guards>): Result | Promise<Result>;
  /**
   * Returns the reply when a guard or `run` throws.
   *
   * @param context - The handler's context and the `error`. If something else was thrown, it's in
   * `error.cause`.
   * @returns The reply.
   */
  onError?(
    context: Context & { error: Error },
  ): HttpReply | EphemeralReply | Promise<HttpReply | EphemeralReply>;
}
