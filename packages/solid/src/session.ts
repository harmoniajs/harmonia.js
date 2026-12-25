import { flush, type Element } from "solid-js";
import type {
  IntegrationContext,
  ViewClick,
  ViewModal,
  ViewMount,
  ViewTarget,
} from "harmonia.js/integrations";
import { accepts, disabled, isDeleted, isRejected, type ControlTarget } from "./discord.js";
import { day, milliseconds, Queue } from "./lifecycle.js";
import { createPersistence, StaleView, type Persistence } from "./persistence.js";
import type { SavedView } from "./record.js";
import { render, type MessagePayload } from "./serialize.js";
import { createTree, layout, type Frame } from "./tree.js";
import type { DurableHandle, LiveRequest, Request, ViewHandle } from "./view.js";

type Replacement = () => Element;

/** Discord accepts an interaction's token for 15 minutes. */
export const tokenLifetime = 15 * 60_000;

/** Discord waits 3 seconds for the answer to a click. */
const answerTime = 3000;

interface SessionOptions {
  id: string;
  app: IntegrationContext;
  owner: string | null;
  /** `Infinity` if it never expires. */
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
      : createPersistence(options.app.state, options.id, request, restored?.encoded);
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
  private changedAt: number;
  private idleAt: number | null;
  private usedAt = Date.now();
  private timer?: ReturnType<typeof setTimeout>;
  private current: Frame;
  /** The last message of a view that ended. */
  private final?: MessagePayload;
  private updating = false;
  private ending?: { replacement?: Replacement };
  closed = false;
  readonly handle: ViewHandle | DurableHandle<object>;

  constructor(
    private readonly options: SessionOptions,
    view: LiveRequest | Persistence,
    saved?: SavedView,
  ) {
    const { id } = options;
    const settings = "definition" in view ? view.definition : view;
    if ("definition" in view) this.persistence = view;
    this.idle = settings.idle === undefined ? null : milliseconds(settings.idle);
    if (settings.onIdle && !this.idle) throw new Error("onIdle requires idle");
    this.onIdle = settings.onIdle;
    this.changedAt = saved?.changedAt ?? 0;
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
          else void this.handle.end(replacement).catch(this.report);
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

  /** Logs an error that no caller gets. A deleted message or a newer copy elsewhere is fine. */
  readonly report = (error: unknown) => {
    if (error instanceof StaleView || isDeleted(error)) return;
    this.options.app.report(error);
  };

  /** Runs one operation at a time. A copy that closed or is outdated has to be loaded again. */
  private run<Value>(operation: () => Promise<Value>) {
    return this.queue.run(async () => {
      this.usedAt = Date.now();
      try {
        if (this.closed && this.persistence && !this.final) throw new StaleView();
        return await operation();
      } catch (error) {
        if (error instanceof StaleView) this.close();
        throw error;
      }
    });
  }

  /** The message as it should look. */
  get message() {
    return this.final ?? this.current.payload;
  }

  /** Whether nobody has changed the view since it had this message. */
  async isNewest(message: MessagePayload) {
    return message === this.message && !(await this.persistence?.isOutdated());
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
    try {
      this.target = await context.send(this.current.payload);
    } catch (error) {
      // Nobody can click a message that doesn't exist, so don't keep its state.
      if (isRejected(error)) await this.persistence?.clear().catch(this.report);
      throw error;
    }
    // The message is out, and its controls work even if these fail.
    await this.save(this.current, this.idleAt).catch(this.report);
    await this.schedule().catch(this.report);
  }

  private async restore({ target, layout: saved }: SavedView) {
    this.target = target;
    if ((await layout(this.current)) !== saved) {
      // Controls without an ID get new custom IDs, so clicks on the old ones are refused.
      this.current = this.tree.refresh();
      await this.save(this.current, this.idleAt);
    }
    if (this.options.app.resident) await this.schedule();
  }

  private async save(frame: Frame, idleAt: number | null) {
    const { target, changedAt } = this;
    const { owner, expiresAt } = this.options;
    await this.persistence?.save(frame, {
      target,
      owner,
      changedAt,
      expiresAt: expiresAt === Infinity ? null : expiresAt,
      idleAt,
    });
  }

  /** Closes this copy if another process has saved a newer one. */
  isCurrent() {
    return this.queue.run(async () => {
      this.usedAt = Date.now();
      if (await this.persistence?.isOutdated()) this.close();
      return !this.closed;
    });
  }

  /** Runs a click. Resolves to true if it counted, but an earlier update might arrive after it. */
  dispatch(click: ViewClick, target: ControlTarget) {
    return this.run(() => this.click(click, target));
  }

  private async click(click: ViewClick, { control }: ControlTarget) {
    const { owner, expiresAt } = this.options;
    const { channelId, messageId } = click;
    // It closed while this click was waiting, so it has to be loaded again.
    if (this.closed) throw new StaleView();
    this.target ??= { channelId, messageId };
    const elsewhere = messageId !== this.target.messageId || channelId !== this.target.channelId;
    if (elsewhere || Date.now() >= expiresAt) return click.refuse("expired");
    if (owner !== null && click.userId !== owner) return click.refuse("notYours");
    if (this.isIdle()) return this.finish(this.onIdle, click);
    const action = this.current.actions.get(control);
    if (!action || !accepts(action, click)) {
      // The message shows an older frame, because of a double click or a failed edit.
      await this.write(this.current.payload, click);
      return click.refuse("changed");
    }
    // Without an ID, the click came from the newest message, so every update has arrived.
    const mayBeOverwritten = action.id !== undefined && Date.now() - this.changedAt < answerTime;
    const { context, interaction, userId, values } = click;
    if (action.modal) {
      const { onSubmit, ...modal } = action.modal();
      if (!click.read) return this.open(modal, click);
      const fields = click.read(modal.fields);
      await this.change(() => onSubmit({ ...context, interaction, userId, fields }), click);
    } else
      await this.change(() => action.handler?.({ ...context, interaction, userId, values }), click);
    return mayBeOverwritten;
  }

  /** Opens a modal. The message stays as it is, but this counts as using the view. */
  private async open(modal: ViewModal, click: ViewClick) {
    await click.open(modal);
    if (!this.idle) return;
    this.idleAt = this.nextIdle();
    await this.save(this.current, this.idleAt).catch(this.report);
    await this.schedule().catch(this.report);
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
      this.changedAt = Date.now();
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
    try {
      await this.write(this.current.payload, click);
    } catch (error) {
      if (isDeleted(error)) {
        this.close();
        await this.persistence?.clear().catch(this.report);
      }
      throw error;
    }
    if (click) await this.schedule().catch(this.report);
  }

  private changed() {
    if (this.updating || this.closed) return;
    void this.run(async () => {
      if (!this.closed) await this.change();
    }).catch(this.report);
  }

  private async write(message: MessagePayload, click?: ViewClick) {
    const { mounted, target } = this;
    if (click) await click.update(message);
    else if (mounted?.edit && Date.now() < mounted.createdAt + tokenLifetime)
      await mounted.edit(message);
    else if (target) await this.options.app.edit(target, message);
    else throw new Error("Discord has not confirmed this view's message");
  }

  private nextIdle() {
    return this.idle ? Date.now() + this.idle : null;
  }

  private isIdle() {
    return this.idleAt !== null && Date.now() >= this.idleAt;
  }

  /**
   * When this copy closes. Without `idle`, nothing has to happen on time, so a copy that nobody
   * used for a day doesn't stay in memory. The next click loads it again.
   */
  private get closesAt() {
    return Math.min(this.options.expiresAt, this.idleAt ?? this.usedAt + day);
  }

  private async schedule() {
    const { id, app } = this.options;
    if (!app.resident) {
      if (this.idleAt !== null) await app.schedule?.(id, this.idleAt);
      return;
    }
    clearTimeout(this.timer);
    // Timers can't wait longer than 24 days. If it's too early, `expire()` sets another one.
    const wait = Math.min(this.closesAt - Date.now(), day);
    this.timer = setTimeout(() => void this.expire().catch(this.report), wait);
    this.timer.unref?.();
  }

  /** Ends the view if it's idle, and closes this copy if it's too old or unused. */
  expire() {
    return this.queue.run(async () => {
      if (this.closed) return;
      try {
        if (this.isIdle()) await this.finish(this.onIdle);
        else if (Date.now() >= this.closesAt) this.close();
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
    this.final = message;
    this.close();
    try {
      await this.write(message, click);
    } catch (error) {
      if (isDeleted(error)) return;
      // Save it as idle, so the next click ends it again.
      await this.save(this.current, 0).catch(this.report);
      throw error;
    }
  }

  detach() {
    return this.queue.run(async () => this.close());
  }

  private close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.options.closed();
    try {
      this.tree.dispose();
    } catch (error) {
      this.report(error);
    }
  }
}
