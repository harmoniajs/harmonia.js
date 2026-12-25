import type {
  APIApplicationCommandInteraction,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { BotContext } from "./http-bot.js";
import type { HttpModule } from "./http.js";
import type { HttpFieldMap } from "./http-fields.js";
import type { GuardCheck, GuardedContext } from "./http-guards.js";
import type { Cooldown } from "./http-messages.js";
import type { EphemeralReply, HttpReply, HttpResult } from "./http-replies.js";
import type { BoundMount } from "./integrations.js";
import type { Log } from "./logger.js";
import type { FailedFormContext, FormContext, ModalForm } from "./modal-form.js";
import type { SentMessage } from "./sent-message.js";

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

/** What every handler and guard receives. */
export interface HandlerContext extends BotContext {
  /** The `env` passed to `fetch`. */
  env: HttpEnv;
  /** Discord's interaction payload. */
  interaction:
    | APIApplicationCommandInteraction
    | APIMessageComponentInteraction
    | APIModalSubmitInteraction;
  /** The module that has the command or component, unless `createHandler()` has it directly. */
  module?: HttpModule;
  /** Logs under the module's name, with the handler's name and the interaction's ID. */
  log: Log;
  /** Sends a view as the reply and returns its handle. Return the handle as well. */
  mount: BoundMount;
  /**
   * Replies before the handler is done, and returns where the message is. Return that as well, since
   * it's the reply.
   */
  send: (reply: HttpReply | EphemeralReply) => Promise<SentMessage>;
}

/**
 * Settings that commands, buttons, select menus and modals share.
 *
 * @typeParam Context - What the guards receive.
 * @typeParam Fields - The fields of the handler's `modal`, if it has one.
 * @typeParam Result - What `run` returns. A component can return nothing, which leaves its message
 * as it is.
 */
export interface Handler<
  Context,
  Guards = readonly GuardCheck<Context>[],
  Fields extends HttpFieldMap | undefined = undefined,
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
  /**
   * How long people wait after using this, such as `"10m"`, or an object to change who waits and
   * what they see. It doesn't count if a guard says no or something throws.
   *
   * @defaultValue No cooldown.
   */
  readonly cooldown?: Cooldown;
  /** Handles the interaction and returns the reply. */
  run(
    context: Answered<Context, Fields> & GuardedContext<Guards> & FormContext<Fields>,
  ): Result | Promise<Result>;
  /**
   * Returns the reply when a guard or `run` throws.
   *
   * @param context - The handler's context and the `error`. If something else was thrown, it's in
   * `error.cause`.
   * @returns The reply. If it returns nothing, the module's `onError` runs.
   */
  onError?(
    context: (Context | Answered<Context, Fields>) & FailedFormContext<Fields> & { error: Error },
  ): HttpResult | void | Promise<HttpResult | void>;
}

/** What `run` receives. With a `modal`, `interaction` is the submission. */
type Answered<Context, Fields extends HttpFieldMap | undefined> = Fields extends HttpFieldMap
  ? Omit<Context, "interaction"> & {
      /** Discord's interaction payload. */
      interaction: APIModalSubmitInteraction;
    }
  : Context;

/** A handler that can have a `modal`. */
export interface WithModal<Fields extends HttpFieldMap | undefined> {
  /**
   * Opens before `run`, which gets its `fields`. Create it with `modal()`, without an `id` or `run`.
   * Guards run before it opens, and again when it's submitted.
   */
  readonly modal?: ModalForm<Fields>;
}
