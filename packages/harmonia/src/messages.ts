import type { RepliableInteraction } from "discord.js";
import type { CooldownSettings, CooldownStatus } from "./cooldown.js";
import type { Duration } from "./duration.js";
import type { JumpForm } from "./page-settings.js";
import type { CommandResponse, ResponseValue, WrappedResponse } from "./responses.js";

/** What a function that creates a {@link RefusalReply} receives. */
export interface RefusalContext {
  /** The Discord.js interaction. */
  interaction: RepliableInteraction;
}

/** What someone sees if they can't use something: a reply, or a function that creates one. */
export type RefusalReply =
  | ResponseValue
  | ((
      context: RefusalContext,
    ) => ResponseValue | WrappedResponse | Promise<ResponseValue | WrappedResponse>);

/** What a function that creates a {@link CooldownReply} receives. */
export interface CooldownContext extends RefusalContext, CooldownStatus {}

/** What someone sees if they have to wait: a reply, or a function that creates one. */
export type CooldownReply =
  | ResponseValue
  | ((context: CooldownContext) => CommandResponse | Promise<CommandResponse>);

/** How long to wait after each use, or all of a cooldown's settings. */
export type Cooldown = Duration | CooldownSettings<CooldownReply>;

/** Replaces Harmonia's own messages. Only the user sees them. */
export interface Messages {
  /**
   * For someone who uses a component or view that expired, ended or was already used.
   *
   * @defaultValue "This interaction is no longer available."
   */
  readonly expired?: RefusalReply;
  /**
   * For someone who uses a component or view that belongs to someone else.
   *
   * @defaultValue "This interaction belongs to someone else."
   */
  readonly notYours?: RefusalReply;
  /**
   * For someone whose click came just after a view changed.
   *
   * @defaultValue "This message changed. Try again."
   */
  readonly changed?: RefusalReply;
  /**
   * For someone who has to wait. A `reply` in a handler's `cooldown` goes first.
   *
   * @defaultValue "You can use this again in 3 hours."
   */
  readonly cooldown?: CooldownReply;
  /** The form that asks for a page to jump to in a list from `pages()`. */
  readonly jump?: JumpForm | ((context: RefusalContext) => JumpForm);
}
