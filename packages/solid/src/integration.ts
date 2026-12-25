import type {
  Integration,
  IntegrationContext,
  IntegrationRuntime,
  ViewClick,
  ViewMount,
  ViewResponse,
} from "harmonia.js/integrations";
import { parseCustomId } from "./discord.js";
import { day, milliseconds } from "./lifecycle.js";
import { StaleView } from "./persistence.js";
import { readRecord, storeKey, validateState } from "./record.js";
import { openSession, tokenLifetime, type Session } from "./session.js";
import type { DurableView, Request } from "./view.js";

/** Each try uses the store twice, and a free Worker gets 50 requests to other services. */
const maxTries = 20;

/** How long updates over HTTP get to arrive, in milliseconds. */
const arrivalTime = 1000;

export const integration: Integration = { name: "solid", create };

function create(app: IntegrationContext): IntegrationRuntime {
  if (!app.resident && !app.state.compareAndSet)
    throw new Error("Durable views over HTTP need a state store with compareAndSet");
  const definitions = new Map(app.views.map((view) => [view.id, view as DurableView<object>]));
  const sessions = new Map<string, Promise<Session | undefined>>();
  let detached = false;

  function options(id: string, owner: string | null, expiresAt: number) {
    return { id, app, owner, expiresAt, closed: () => sessions.delete(id) };
  }

  async function mount(id: string, view: ViewResponse, context: ViewMount) {
    const request = view as ViewResponse & Request;
    const { shared, ownerId = context.userId } = view.options;
    const owner = shared ? null : ownerId;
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
    const { lifetime = day } = definition;
    const expiresAt = lifetime === null ? Infinity : Date.now() + milliseconds(lifetime);
    const initial = await validateState(definition.state, request.initial);
    return openSession(options(id, owner, expiresAt), { definition, initial }, context);
  }

  async function restore(id: string) {
    const encoded = await app.state.get(storeKey(id));
    const record = encoded && readRecord(encoded);
    if (!record) return;
    const expiresAt = record.expiresAt ?? Infinity;
    if (expiresAt <= Date.now()) return;
    const definition = definitions.get(record.definition);
    if (!definition) return;
    let initial;
    try {
      initial = await validateState(definition.state, record.state);
    } catch (cause) {
      // The state stays saved, so that undoing the change makes the view work again.
      app.report(new Error(`Saved state of view ${definition.id} doesn't fit`, { cause }));
      return;
    }
    return openSession(
      options(id, record.owner, expiresAt),
      { definition, initial },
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
    if (detached) throw new Error("Harmonia has detached");
    const cached = await sessions.get(id);
    if (await cached?.isCurrent()) return cached;
    return sessions.get(id) ?? track(id, restore(id));
  }

  /** Runs a click. If someone else saves the view first, it runs again on the state they saved. */
  async function use(click: ViewClick, tries: number): Promise<void> {
    try {
      const target = parseCustomId(click.customId);
      const session = target && (await load(target.view));
      if (!session) return await click.refuse("expired");
      const mayBeOverwritten = await session.dispatch(click, target);
      if (mayBeOverwritten && click.edit)
        await settle(session, target.view, click.edit).catch(session.report);
    } catch (error) {
      if (!(error instanceof StaleView) || tries === 1 || detached) throw error;
      await use(click, tries - 1);
    }
  }

  /**
   * Shows the newest message again once every update has arrived. Over HTTP, the update that someone
   * hadn't seen when they clicked can arrive after their own.
   */
  async function settle(session: Session, id: string, edit: NonNullable<ViewClick["edit"]>) {
    const shown = session.message;
    await new Promise((done) => setTimeout(done, arrivalTime));
    // Whoever changed it in the meantime does this too.
    if (!(await session.isNewest(shown))) return;
    for (let newest: Session | undefined = session; newest; newest = await load(id)) {
      const { message } = newest;
      await edit({ ...message, files: undefined });
      if (await newest.isNewest(message)) return;
    }
  }

  return {
    async mount(view, context) {
      if (detached) throw new Error("Harmonia has detached");
      const id = crypto.randomUUID().replaceAll("-", "");
      const session = await track(id, mount(id, view, context));
      return session.handle;
    },
    async get(definition, id) {
      const session = await load(id);
      if (session?.definition !== definition) return;
      await session.expire();
      return session.closed ? undefined : session.handle;
    },
    async wake(id) {
      try {
        const session = await load(id);
        await session?.expire();
      } catch (error) {
        // Someone just used the view, so it isn't idle.
        if (!(error instanceof StaleView)) throw error;
      }
    },
    async dispatch(click) {
      try {
        await use(click, maxTries);
      } catch (error) {
        const stale = error instanceof StaleView;
        if (!stale) app.report(error);
        const told = stale
          ? click.refuse("changed")
          : click.tell("This view could not be updated.");
        await told.catch(app.report);
      }
    },
    async detach() {
      detached = true;
      const closing = [...sessions.values()].map(async (opening) => {
        // Whoever opened the view gets the error if that fails.
        const session = await opening.catch(() => undefined);
        await session?.detach();
      });
      await Promise.all(closing);
    },
  };
}
