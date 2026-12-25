import type { CooldownScope, CooldownSettings, CooldownStatus } from "../cooldown.js";
import { milliseconds, type Duration } from "../duration.js";
import type { StateStore } from "../store.js";
import { isObject } from "./values.js";

interface Use {
  readonly store: StateStore;
  /** The app and the handler that the cooldown is for. */
  readonly owner: readonly string[];
  /** The IDs of who uses it, and where. */
  readonly sender: Readonly<Record<CooldownScope, string | null | undefined>>;
}

/** The time between two uses of a handler. What's saved is when the last one was. */
export function createCooldown<Reply>(
  cooldown: Duration | CooldownSettings<Reply>,
  { store, owner, sender }: Use,
) {
  const settings: CooldownSettings<Reply> = isObject(cooldown) ? cooldown : { time: cooldown };
  const { per = "user", reply } = settings;
  const time = milliseconds(settings.time);
  const id = sender[per] ?? sender.channel;
  // Memcached doesn't allow spaces, and names can have them.
  const key = `harmonia:cooldown:${[...owner, id].map(String).map(encodeURIComponent).join(":")}`;
  let started: string | undefined;

  async function replace(last: string | null, next: string | null) {
    if (store.compareAndSet) return store.compareAndSet(key, last, next, time);
    if (next === null) await store.delete(key);
    else await store.set(key, next, time);
    return true;
  }

  function statusAt(now: number, last: string | null): CooldownStatus | undefined {
    const end = Number(last) + time;
    return end > now
      ? { ready: `<t:${Math.ceil(end / 1000)}:R>`, readyAt: new Date(end) }
      : undefined;
  }

  return {
    reply,
    /** Returns when the cooldown ends if it's still on. */
    check: async () => statusAt(Date.now(), await store.get(key)),
    /** Counts a use, or returns when the cooldown ends if it's still on. */
    async start() {
      while (true) {
        const last = await store.get(key);
        const now = Date.now();
        const status = statusAt(now, last);
        if (status) return status;
        const next = String(now);
        // If someone else was faster, the next round finds their use.
        if (!(await replace(last, next))) continue;
        started = next;
        return undefined;
      }
    },
    /** Takes back a use that failed. */
    async undo() {
      if (started) await replace(started, null);
    },
  };
}

export const defaultCooldownReply = ({ ready }: CooldownStatus) =>
  `You can use this again ${ready}.`;
