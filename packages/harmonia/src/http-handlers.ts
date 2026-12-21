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
 * Augment to type the `env` that handlers receive.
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

/** The `env` that handlers receive: `Register["env"]` if set, otherwise `Cloudflare.Env`. */
export type HttpEnv = Register extends { env: infer Env } ? Env : Cloudflare.Env;

/** Who can use a control. Defaults to the user whose interaction creates it. */
export type HttpOwner = { ownerId?: string; shared?: never } | { ownerId?: never; shared: true };

interface Create<Kind> {
  <Options extends object, Data extends Kind>(
    component: HttpComponent<Options, Data>,
    ...options: OptionalArguments<NoInfer<Options> & HttpOwner>
  ): Promise<Data>;
}

/** What guards, `run` and `onError` receive for any interaction. */
export interface HandlerContext {
  /** The `env` passed to the handler's `fetch`. */
  env: HttpEnv;
  /** The interaction payload from Discord. */
  interaction:
    | APIApplicationCommandInteraction
    | APIMessageComponentInteraction
    | APIModalSubmitInteraction;
  /** Creates a registered button or select menu. */
  make: Create<APIComponentInMessageActionRow>;
  /** Creates a registered modal. Return it to open it. */
  open: Create<APIModalInteractionResponseCallbackData>;
  /** Sends a view and returns its handle. The handler doesn't need to return a reply. */
  mount: BoundMount;
}

/** Settings shared by commands, controls and modals. */
export interface Handler<Context, Guards = readonly GuardCheck<Context>[]> {
  /** Acknowledges the interaction before `run`, then edits in its reply. */
  readonly defer?: boolean;
  /** Shows replies only to the user of the interaction. */
  readonly ephemeral?: boolean;
  /** Checks that run in order before `run`. The first denial stops the handler. */
  readonly guards?: Guards;
  /** Handles the interaction and returns its reply. */
  run(context: Context & GuardExtensions<Guards>): HttpResult | Promise<HttpResult>;
  /**
   * Returns the reply to send when a guard or `run` throws.
   *
   * @param context - The handler's context. `error` is the thrown value, or an `Error` with it
   * as `cause` if it isn't one.
   */
  onError?(
    context: Context & { error: Error },
  ): HttpReply | EphemeralReply | Promise<HttpReply | EphemeralReply>;
}
