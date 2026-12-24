import type { Duration } from "./duration.js";

/** Who has to wait: only the user, or everyone in the same server or channel. */
export type CooldownScope = "user" | "guild" | "channel";

/** Settings for a cooldown. */
export interface CooldownSettings<Reply> {
  /** How long to wait after each use. */
  readonly time: Duration;
  /**
   * Who has to wait. In a DM, `"guild"` is the same as `"channel"`.
   *
   * @defaultValue "user"
   */
  readonly per?: CooldownScope;
  /**
   * What someone sees if they have to wait. Only they can see it.
   *
   * @defaultValue The app's `messages.cooldown`.
   */
  readonly reply?: Reply;
}

/** When a cooldown ends. */
export interface CooldownStatus {
  /** The time that's left, such as "in 3 hours". Discord translates it and keeps it up to date. */
  ready: string;
  /** When it ends. */
  readyAt: Date;
}
