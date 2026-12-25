import { MessageFlags, type APIMessage } from "discord-api-types/v10";
import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import { encode, request } from "./discord-request.js";
import { storeFor } from "./http-config.js";
import { createIdleTimers, idleKey, isShown, longestIdle, type IdlePage } from "./idle-pages.js";
import { isDeleted } from "./rejection.js";

/** What's saved until the deadline, because a Worker forgets everything after a request. */
interface SavedPage extends IdlePage {
  /** The webhook of the interaction that showed the page, which can still edit its message. */
  readonly webhook: string;
}

export type HttpIdle = ReturnType<typeof createHttpIdle>;

/** Greys out pages that nobody uses, on time if the handler is resident or has `schedule`. */
export function createHttpIdle(config: HttpConfig) {
  const { resident, schedule } = config;
  const timers = createIdleTimers();

  async function end({ webhook, ...page }: SavedPage) {
    const send = config.fetch ?? fetch;
    const url = `${webhook}/messages/@original`;
    try {
      const response = await request(send, url, {}, { action: "message lookup" });
      const { components, flags = 0 } = (await response.json()) as APIMessage;
      if (!isShown(page, components)) return;
      const body = {
        components: [...page.components],
        flags: flags & MessageFlags.IsComponentsV2,
        allowed_mentions: { parse: [] },
      };
      const init = { method: "PATCH", ...encode({ body }) };
      await request(send, url, init, { action: "message edit" });
    } catch (error) {
      if (!isDeleted(error)) throw error;
    }
  }

  return {
    /** @param report - Logs an error that comes after the interaction. */
    async start(page: SavedPage, env: HttpEnv, report: (error: unknown) => void) {
      if (resident) return timers.start(page, () => void end(page).catch(report));
      if (!schedule)
        throw new Error("Set `schedule` or `resident` in createHandler to use `idle` in pages()");
      const id = idleKey(page.token);
      await storeFor(config, env)().set(id, JSON.stringify(page), longestIdle);
      await schedule(id, page.deadline, env);
    },
    async wake(env: HttpEnv, id: string) {
      const saved = await storeFor(config, env)().get(id);
      if (!saved) return;
      const page = JSON.parse(saved) as SavedPage;
      // Someone turned the page after this was scheduled.
      if (Date.now() < page.deadline) await schedule?.(id, page.deadline, env);
      else await end(page);
    },
    stop: timers.stop,
  };
}
