import { flush, type Element } from "solid-js";
import type {
  IntegrationContext,
  ViewClick,
  ViewMount,
  ViewTarget,
} from "harmonia.js/integrations";
import { accepts, disabled } from "./discord.js";
import { milliseconds, Queue } from "./lifecycle.js";
import { createPersistence, StaleView, type Persistence } from "./persistence.js";
import type { SavedView } from "./record.js";
import { render, type MessagePayload } from "./serialize.js";
import { createTree, layout, type Frame } from "./tree.js";
import type { DurableHandle, LiveRequest, Request, ViewHandle } from "./view.js";

type Replacement = () => Element;

export const unavailable = "This interaction is no longer available.";
export const changed = "This message changed. Try again.";

/** Discord accepts an interaction's token for 15 minutes. */
export const tokenLifetime = 15 * 60_000;

interface SessionOptions {
  id: string;
  app: IntegrationContext;
  owner: string | null;
  expiresAt: number;
  closed(): void;
}

/** A saved view and the exact text it was read from. */
export interface Restored {
  record: SavedView;
  encoded: string;
}

export async function openSession(
  options: SessionOptions,
  request: Request,
  origin: ViewMount | Restored,
) {
  const restored = "record" in origin ? origin : undefined;
  const view =
    "live" in request
      ? request.live
      : await createPersistence(options.app.state, options.id, request, restored?.encoded);
  const session = new Session(options, view, restored?.record);
  await session.start(origin);
  return session;
}

export class Session {
  private readonly queue = new Queue();
  private readonly tree;
  private readonly idle;
  private readonly onIdle;
  private readonly persistence?: Persistence;
  private mounted?: ViewMount;
  private target: ViewTarget | null = null;
  private idleAt: number | null;
  private timer?: ReturnType<typeof setTimeout>;
  private current: Frame;
  private updating = false;
  private ending?: { replacement?: Replacement };
  closed = false;
  readonly handle: ViewHandle | DurableHandle<object>;

  constructor(
    private readonly options: SessionOptions,
    view: LiveRequest | Persistence,
    saved?: SavedView,
  ) {
    const { id, app } = options;
    const settings = "definition" in view ? view.definition : view;
    if ("definition" in view) this.persistence = view;
    this.idle = settings.idle === undefined ? null : milliseconds(settings.idle);
    if (settings.onIdle && !this.idle) throw new Error("onIdle requires idle");
    this.onIdle = settings.onIdle;
    this.idleAt = saved ? saved.idleAt : this.nextIdle();

    const { persistence } = this;
    const end = (replacement?: Replacement) => this.run(() => this.finish(replacement));
    this.handle = persistence
      ? {
          id,
          end,
          state: persistence.state,
          setState: (update) => this.run(() => this.change(() => persistence.update(update))),
        }
      : { id, end };
    this.tree = createTree(
      () => view.render(),
      {
        id,
        end: (replacement) => {
          if (this.updating) this.ending = { replacement };
          else void this.handle.end(replacement).catch(app.report);
        },
      },
      () => this.changed(),
      saved?.revision,
    );
    try {
      this.current = this.tree.read();
    } catch (error) {
      this.tree.dispose();
      throw error;
    }
  }

  /** Runs one operation at a time. A view that changed elsewhere has to be loaded again. */
  private run(operation: () => Promise<void>) {
    return this.queue.run(async () => {
      try {
        await operation();
      } catch (error) {
        if (error instanceof StaleView) this.close();
        throw error;
      }
    });
  }

  get definition() {
    return this.persistence?.definition;
  }

  start(origin: ViewMount | Restored) {
    return this.queue.run(async () => {
      try {
        if ("record" in origin) await this.restore(origin.record);
        else await this.mount(origin);
      } catch (error) {
        this.close();
        throw error;
      }
    });
  }

  private async mount(context: ViewMount) {
    if (this.persistence && this.idle && context.ephemeral)
      throw new Error("Durable views with idle need a public message");
    this.mounted = context;
    // Save before sending, so the first click finds the view however soon it comes.
    await this.save(this.current, this.idleAt);
    this.target = await context.send(this.current.payload);
    try {
      await this.save(this.current, this.idleAt);
    } catch (error) {
      if (!(error instanceof StaleView)) throw error;
    }
    await this.schedule();
  }

  private async restore({ target, layout: saved }: SavedView) {
    this.target = target;
    if ((await layout(this.current)) !== saved) {
      // Give changed controls new IDs, so clicks on the old ones are refused.
      this.current = this.tree.refresh();
      await this.save(this.current, this.idleAt);
    }
    if (this.options.app.resident) await this.schedule();
  }

  private async save(frame: Frame, idleAt: number | null) {
    const { target } = this;
    const { owner, expiresAt } = this.options;
    await this.persistence?.save(frame, { target, owner, expiresAt, idleAt });
  }

  dispatch(click: ViewClick, revision: number, index: number) {
    return this.run(() => this.click(click, revision, index));
  }

  private async click(click: ViewClick, revision: number, index: number) {
    const { owner, expiresAt } = this.options;
    const { channelId, messageId } = click;
    this.target ??= { channelId, messageId };
    const elsewhere = messageId !== this.target.messageId || channelId !== this.target.channelId;
    if (this.closed || elsewhere || Date.now() >= expiresAt) return click.tell(unavailable);
    if (owner !== null && click.userId !== owner)
      return click.tell("This interaction belongs to someone else.");
    if (this.isIdle()) return this.finish(this.onIdle, click);
    if (this.current.revision !== revision) {
      // The message shows an older frame, because of a double click or a failed edit.
      await this.write(this.current.payload, click);
      return click.tell(changed);
    }
    const action = this.current.actions[index];
    if (!action || !accepts(action, click)) return click.tell(unavailable);
    const { interaction, userId, values } = click;
    await this.change(() => action.handler({ interaction, userId, values }), click);
  }

  private async change(operation?: () => void, click?: ViewClick) {
    if (this.closed) throw new Error("This view has ended");
    this.updating = true;
    try {
      await operation?.();
      if (this.ending) {
        flush();
        return await this.finish(this.ending.replacement, click);
      }
      const next = this.tree.read();
      if (!operation && next === this.current) return;
      const idleAt = click ? this.nextIdle() : this.idleAt;
      await this.save(next, idleAt);
      this.current = next;
      this.idleAt = idleAt;
    } catch (error) {
      if (!this.closed) this.persistence?.rollback();
      throw error;
    } finally {
      this.updating = false;
      this.ending = undefined;
    }
    // A background signal may have changed while the store was saving this revision.
    if (this.tree.latest !== this.current) this.changed();
    await this.write(this.current.payload, click);
    if (click) await this.schedule();
  }

  private changed() {
    if (this.updating || this.closed) return;
    void this.run(async () => {
      if (!this.closed) await this.change();
    }).catch(this.options.app.report);
  }

  private async write(message: MessagePayload, click?: ViewClick) {
    const { mounted, target } = this;
    if (click) await click.update(message);
    else if (mounted && Date.now() < mounted.createdAt + tokenLifetime) await mounted.edit(message);
    else if (target) await this.options.app.edit(target, message);
    else throw new Error("Discord has not confirmed this view's message");
  }

  private nextIdle() {
    return this.idle ? Date.now() + this.idle : null;
  }

  private isIdle() {
    return this.idleAt !== null && Date.now() >= this.idleAt;
  }

  private async schedule() {
    const { id, app, expiresAt } = this.options;
    if (!app.resident) {
      if (this.idleAt !== null) await app.schedule?.(id, this.idleAt);
      return;
    }
    clearTimeout(this.timer);
    const deadline = Math.min(this.idleAt ?? Infinity, expiresAt);
    this.timer = setTimeout(() => void this.expire().catch(app.report), deadline - Date.now());
    this.timer.unref?.();
  }

  /** Ends the view if it's idle or too old. */
  expire() {
    return this.queue.run(async () => {
      if (this.closed) return;
      try {
        if (this.isIdle()) await this.finish(this.onIdle);
        else if (Date.now() >= this.options.expiresAt) this.close();
        else await this.schedule();
      } catch (error) {
        this.close();
        throw error;
      }
    });
  }

  private async finish(replacement?: Replacement, click?: ViewClick) {
    if (this.closed) return;
    const message = replacement ? render(replacement) : disabled(this.current.payload);
    await this.persistence?.clear();
    this.close();
    await this.write(message, click);
  }

  detach() {
    return this.queue.run(async () => this.close());
  }

  private close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.options.closed();
    this.tree.dispose();
  }
}
