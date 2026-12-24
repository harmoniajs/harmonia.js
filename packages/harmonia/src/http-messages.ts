import type { CooldownSettings, CooldownStatus } from "./cooldown.js";
import type { Duration } from "./duration.js";
import type { HandlerContext } from "./http-handlers.js";
import type { HttpReply, HttpResult } from "./http-replies.js";

/** What a function that creates a {@link CooldownReply} receives. */
export interface CooldownContext
  extends CooldownStatus, Pick<HandlerContext, "env" | "interaction"> {}

/** What someone sees if they have to wait: a reply, or a function that creates one. */
export type CooldownReply =
  | HttpReply
  | ((context: CooldownContext) => HttpResult | Promise<HttpResult>);

/** How long to wait after each use, or all of a cooldown's settings. */
export type Cooldown = Duration | CooldownSettings<CooldownReply>;

/** Replaces Harmonia's own messages. */
export interface Messages {
  /**
   * For someone who has to wait. A `reply` in a handler's `cooldown` goes first.
   *
   * @defaultValue "You can use this again in 3 hours."
   */
  readonly cooldown?: CooldownReply;
}
