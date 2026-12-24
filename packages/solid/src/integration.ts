import type {
  Integration,
  IntegrationContext,
  IntegrationRuntime,
  ViewClick,
  ViewMount,
  ViewResponse,
} from "harmonia.js/integrations";
import { parseCustomId } from "./discord.js";
import { StaleView } from "./persistence.js";
import { readRecord, storeKey } from "./record.js";
import { changed, openSession, tokenLifetime, unavailable, type Session } from "./session.js";
import type { DurableView, Request } from "./view.js";

const durableLifetime = 24 * 60 * 60_000;

export const integration: Integration = { name: "solid", create };

function create(app: IntegrationContext): IntegrationRuntime {
  if (!app.resident && !app.state.compareAndSet)
    throw new Error("Durable views over HTTP need a state store with compareAndSet");
  const definitions = new Map(app.views.map((view) => [view.id, view as DurableView<object>]));
  const sessions = new Map<string, Promise<Session | undefined>>();
  const running = new Set<Promise<unknown>>();
  let detached = false;

  function options(id: string, owner: string | null, expiresAt: number) {
    return { id, app, owner, expiresAt, closed: () => sessions.delete(id) };
  }

  async function mount(id: string, view: ViewResponse, context: ViewMount) {
    const request = view as ViewResponse & Request;
    const owner = view.options.shared ? null : context.userId;
    if ("live" in request) {
      if (!app.resident)
        throw new Error("Live views need `resident: true`. Use durable() on serverless hosts.");
      const expiresAt = context.createdAt + tokenLifetime;
      if (expiresAt <= Date.now()) throw new Error("This interaction is too old for a live view");
      return openSession(options(id, owner, expiresAt), request, context);
    }
    const { definition } = request;
    if (definitions.get(definition.id) !== definition)
      throw new Error(`Register ${definition.id} in \`views\` before using it`);
    return openSession(options(id, owner, Date.now() + durableLifetime), request, context);
  }

  async function restore(id: string) {
    const encoded = await app.state.get(storeKey(id));
    const record = encoded && readRecord(encoded);
    if (!record || record.expiresAt <= Date.now()) return;
    const definition = definitions.get(record.definition);
    if (definition?.version !== record.version) return;
    return openSession(
      options(id, record.owner, record.expiresAt),
      { definition, initial: record.state },
      { record, encoded },
    );
  }

  // Cache the promise so simultaneous lookups and clicks share one root, even during restore.
  function track<T extends Session | undefined>(id: string, opening: Promise<T>): Promise<T> {
    const forget = () => sessions.delete(id);
    sessions.set(id, opening);
    opening.then((session) => session ?? forget(), forget);
    return opening;
  }

  async function load(id: string) {
    const cached = await sessions.get(id);
    if (await cached?.isCurrent()) return cached;
    return sessions.get(id) ?? track(id, restore(id));
  }

  /** Runs something that `detach()` waits for. */
  async function run<Value>(operation: () => Promise<Value>): Promise<Value> {
    if (detached) throw new Error("Harmonia has detached");
    const task = operation();
    running.add(task);
    try {
      return await task;
    } finally {
      running.delete(task);
    }
  }

  async function click(event: ViewClick) {
    const action = parseCustomId(event.customId);
    const session = action && (await load(action.id));
    if (session) await session.dispatch(event, action.revision, action.index);
    else await event.tell(unavailable);
  }

  return {
    mount: (view, context) =>
      run(async () => {
        const id = crypto.randomUUID().replaceAll("-", "");
        const session = await track(id, mount(id, view, context));
        return session.handle;
      }),
    get: (definition, id) =>
      run(async () => {
        const session = await load(id);
        if (session?.definition !== definition) return;
        await session.expire();
        return session.closed ? undefined : session.handle;
      }),
    wake: (id) =>
      run(async () => {
        try {
          const session = await load(id);
          await session?.expire();
        } catch (error) {
          // Someone just used the view, so it isn't idle.
          if (!(error instanceof StaleView)) throw error;
        }
      }),
    async dispatch(event) {
      try {
        await run(() => click(event));
      } catch (error) {
        const stale = error instanceof StaleView;
        if (!stale) app.report(error);
        await event.tell(stale ? changed : "This view could not be updated.").catch(app.report);
      }
    },
    async detach() {
      detached = true;
      await Promise.allSettled(running);
      await Promise.all([...sessions.values()].map(async (opened) => (await opened)?.detach()));
    },
  };
}
