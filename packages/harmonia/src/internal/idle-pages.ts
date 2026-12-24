import { RESTJSONErrorCodes } from "discord-api-types/v10";
import { storeKey } from "./component-state.js";

/** A page that greys out its buttons if nobody uses them. */
export interface IdlePage {
  readonly token: string;
  /** When to grey them out, in Unix milliseconds. */
  readonly deadline: number;
  /** The message's components, with the buttons already greyed out. */
  readonly components: readonly any[];
}

/** Discord lets a bot edit a private message for 15 minutes after each click, in milliseconds. */
export const longestIdle = 15 * 60_000;

/** The time left to send the edit, in milliseconds. */
const margin = 30_000;

/** Finds a page's buttons in its message, and returns `undefined` if there's nothing to grey out. */
export function idlePage(
  token: string,
  idle: number,
  components: readonly unknown[],
): IdlePage | undefined {
  const before = JSON.stringify(components);
  const after = JSON.parse(before, (_key, value) =>
    value?.custom_id?.startsWith(prefix(token)) ? { ...value, disabled: true } : value,
  );
  if (JSON.stringify(after) === before) return undefined;
  const deadline = Date.now() + Math.min(idle, longestIdle - margin);
  return { token, deadline, components: after };
}

const prefix = (token: string) => `h:${token}:`;

/** Whether a message still shows the list. Another button on it could have replaced everything. */
export function isShown({ token }: IdlePage, components: unknown) {
  return JSON.stringify(components).includes(prefix(token));
}

/** Whether the message or its channel is gone, so there's nothing left to grey out. */
export function isDeleted(error: unknown) {
  const { code } = Object(error);
  return code === RESTJSONErrorCodes.UnknownMessage || code === RESTJSONErrorCodes.UnknownChannel;
}

/** Identifies a list for `schedule`, and is where its page is saved until then. */
export const idleKey = (token: string) => `${storeKey(token)}:idle`;

/** Whether an ID from `schedule` is a list's, and not a view's. */
export const isIdleKey = (id: string) => id.startsWith(storeKey(""));

export type IdleTimers = ReturnType<typeof createIdleTimers>;

/** Waits for deadlines while the app runs. */
export function createIdleTimers() {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  return {
    /** Calls `end` at the page's deadline, instead of at the deadline of the list's last page. */
    start({ token, deadline }: IdlePage, end: () => void) {
      clearTimeout(timers.get(token));
      const timer = setTimeout(() => {
        timers.delete(token);
        end();
      }, deadline - Date.now());
      timer.unref?.();
      timers.set(token, timer);
    },
    stop() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}
