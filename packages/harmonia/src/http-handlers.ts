import type {
  APIApplicationCommandInteraction,
  APIComponentInMessageActionRow,
  APIMessageComponentInteraction,
  APIModalInteractionResponseCallbackData,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { OptionalArguments } from "./component-settings.js";
import type { BotContext } from "./http-bot.js";
import type { HttpModule } from "./http.js";
import type { GuardCheck, GuardedContext } from "./http-guards.js";
import type { HttpComponent } from "./http-components.js";
import type { Cooldown } from "./http-messages.js";
import type { EphemeralReply, HttpReply, HttpResult } from "./http-replies.js";
import type { TaskActions } from "./http-tasks.js";
import type { BoundMount } from "./integrations.js";
import type { Log } from "./logger.js";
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

/** Who can use a component. By default, the user whose interaction created it. */
export type HttpOwner = { ownerId?: string; shared?: never } | { ownerId?: never; shared: true };

/** Creates a component. Without a user to assume, `Owner` makes the options say who can use it. */
export interface Create<Kind, Owner = HttpOwner> {
  /**
   * @param component - The definition, registered in `components`.
   * @param options - How it looks, its state if it has a schema, and who can use it: `ownerId` for
   * one user, or `shared: true` for everyone.
   * @returns The component.
   */
  <Options extends object, Data extends Kind>(
    component: HttpComponent<Options, Data>,
    ...options: OptionalArguments<NoInfer<Options> & Owner>
  ): Promise<Data>;
}

/** What every handler and guard receives. */
export interface HandlerContext extends TaskActions, BotContext {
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
  /**
   * Creates a button or select menu. Only this user can use it, unless you pass `shared: true` or
   * an `ownerId`. On a page of a shared list, everyone can.
   */
  make: Create<APIComponentInMessageActionRow>;
  /** Creates a modal. Return it to show it. */
  open: Create<APIModalInteractionResponseCallbackData>;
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
  /**
   * How long people wait after using this, such as `"10m"`, or an object to change who waits and
   * what they see. It doesn't count if a guard says no or something throws.
   *
   * @defaultValue No cooldown.
   */
  readonly cooldown?: Cooldown;
  /** Handles the interaction and returns the reply. */
  run(context: Context & GuardedContext<Guards>): Result | Promise<Result>;
  /**
   * Returns the reply when a guard or `run` throws.
   *
   * @param context - The handler's context and the `error`. If something else was thrown, it's in
   * `error.cause`.
   * @returns The reply. If it returns nothing, the module's `onError` runs.
   */
  onError?(context: Context & { error: Error }): HttpResult | void | Promise<HttpResult | void>;
}
