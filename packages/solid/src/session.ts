import { flush, type Element } from "solid-js";
import type { IntegrationContext, ViewMountContext } from "harmonia.js";
import { accepts, disabledMessage, edit, send, unavailable, type Click } from "./discord.js";
import { milliseconds, Queue } from "./lifecycle.js";
import { createPersistence, type Persistence } from "./persistence.js";
import type { SavedView, Target } from "./record.js";
import { render, type MessagePayload } from "./serialize.js";
import { createTree, type Frame } from "./tree.js";
import type { DurableHandle, LiveRequest, Request, ViewHandle } from "./view.js";

type Replacement = () => Element;

interface SessionOptions {
  id: string;
  app: IntegrationContext;
  owner: string | null;
  expiresAt: number;
  report(cause: unknown): void;
  remove(): void;
}

export async function openSession(
  options: SessionOptions,
  request: Request,
  origin: ViewMountContext | SavedView,
) {
  const { id, app, expiresAt } = options;
  if (expiresAt <= Date.now()) throw new Error("View expired");
  const saved = "revision" in origin ? origin : undefined;
  const view =
    "live" in request ? request.live : await createPersistence(app.state, id, request, saved);
  const session = new Session(options, view, saved);
  await session.start(origin);
  return session;
}

export class Session {
  private readonly queue = new Queue();
  private readonly tree;
  private readonly idle;
  private readonly onIdle;
  private readonly persistence?: Persistence;
  private live?: ViewMountContext;
  private idleAt: number | null;
  private timer?: ReturnType<typeof setTimeout>;
  private target?: Target;
  private current: Frame;
  private pending = false;
  private closed = false;
  private updating = false;
  private ending?: { replacement?: Replacement };
  readonly handle: ViewHandle | DurableHandle<object>;

  constructor(
    private readonly options: SessionOptions,
    view: LiveRequest | Persistence,
    saved?: SavedView,
  ) {
    const { id, report } = options;
    const settings = "definition" in view ? view.definition : view;
    if ("definition" in view) this.persistence = view;
    this.idle = settings.idle === undefined ? null : milliseconds(settings.idle);
    if (settings.onIdle && !this.idle) throw new Error("onIdle requires idle");
    this.onIdle = settings.onIdle;
    this.idleAt = saved ? saved.idleAt : this.nextIdle();

    const { persistence } = this;
    const end = (replacement?: Replacement) => this.queue.run(() => this.finish(replacement));
    this.handle = persistence
      ? {
          id,
          end,
          state: persistence.state,
          setState: (update) => this.queue.run(() => this.change(() => persistence.update(update))),
        }
      : { id, end };
    this.tree = createTree(
      () => view.render(),
      {
        id,
        end: (replacement) => {
          if (this.updating) this.ending = { replacement };
          else void this.handle.end(replacement).catch(report);
        },
      },
      () => this.changed(),
      saved,
    );
    try {
      this.current = this.tree.read();
    } catch (error) {
      this.tree.dispose();
      throw error;
    }
  }

  get definition() {
    return this.persistence?.definition;
  }

  start(origin: ViewMountContext | SavedView) {
    return this.queue.run(async () => {
      try {
        if ("interaction" in origin) await this.mount(origin);
        else await this.restore(origin);
        this.schedule();
      } catch (error) {
        await this.close(false);
        throw error;
      }
    });
  }

  private async mount(context: ViewMountContext) {
    this.target = await send(context, this.current.payload);
    if (!this.persistence) {
      this.live = context;
      return;
    }
    const { owner, expiresAt, report } = this.options;
    try {
      await this.persistence.initialize(this.target, this.current, {
        owner,
        expiresAt,
        idleAt: this.idleAt,
      });
    } catch (error) {
      await this.write(disabledMessage(this.current.payload)).catch(report);
      throw error;
    }
  }

  private async restore(record: SavedView) {
    this.target = record;
    if (this.current.revision !== record.revision)
      await this.persistence?.prepare(this.current, this.idleAt);
    if (this.persistence?.pending) await this.deliver();
  }

  dispatch(reply: Click, revision: number, index: number) {
    return this.queue.run(() => this.click(reply, revision, index));
  }

  private async click(reply: Click, revision: number, index: number) {
    const { interaction } = reply;
    const { owner, expiresAt } = this.options;
    if (this.closed || Date.now() >= expiresAt) return reply.tell(unavailable);
    if (
      interaction.message.id !== this.target?.messageId ||
      interaction.channelId !== this.target.channelId
    )
      return reply.tell(unavailable);
    if (owner !== null && interaction.user.id !== owner)
      return reply.tell("This interaction belongs to someone else.");
    if (this.idleAt !== null && Date.now() >= this.idleAt) return this.finish(this.onIdle, reply);
    if (this.pending || this.current.revision !== revision) {
      if (this.pending) await this.deliver(reply);
      return reply.tell("This message changed. Try again.");
    }
    const action = this.current.actions[index];
    if (!action || !accepts(action, interaction)) return reply.tell(unavailable);
    const values = interaction.isAnySelectMenu() ? interaction.values : [];
    await this.change(() => action.handler({ interaction, values }), reply);
  }

  private async change(operation?: () => void, reply?: Click) {
    if (this.closed) throw new Error("This view has ended");
    this.updating = true;
    try {
      if (operation) await this.tree.run(operation);
      if (this.ending) {
        flush();
        return await this.finish(this.ending.replacement, reply);
      }
      const next = this.tree.read();
      if (!operation && next === this.current) return;
      const deadline = reply ? this.nextIdle() : this.idleAt;
      await this.persistence?.prepare(next, deadline);
      this.current = next;
      this.idleAt = deadline;
    } catch (error) {
      if (!this.closed) this.persistence?.rollback();
      throw error;
    } finally {
      this.updating = false;
      this.ending = undefined;
    }
    // A background signal may have changed while the store was saving this revision.
    if (this.tree.latest !== this.current) this.changed();
    if (reply) this.schedule();
    await this.deliver(reply);
  }

  private changed() {
    if (this.updating || this.closed) return;
    void this.queue
      .run(async () => {
        if (!this.closed) await this.change();
      })
      .catch(this.options.report);
  }

  private async write(payload: MessagePayload, reply?: Click) {
    if (reply) return reply.update(payload);
    if (this.live) await this.live.interaction.editReply(payload);
    else if (this.target) await edit(this.options.app.client, this.target, payload);
  }

  private async deliver(reply?: Click) {
    // A failed edit leaves the old controls on Discord, even for an in-memory view.
    this.pending = true;
    await this.write(this.current.payload, reply);
    await this.persistence?.delivered();
    this.pending = false;
  }

  private nextIdle() {
    return this.idle ? Date.now() + this.idle : null;
  }

  private schedule() {
    clearTimeout(this.timer);
    const deadline = Math.min(this.idleAt ?? Infinity, this.options.expiresAt);
    this.timer = setTimeout(() => {
      void this.queue.run(() => this.expire()).catch(this.options.report);
    }, deadline - Date.now());
    this.timer.unref?.();
  }

  private async expire() {
    if (this.closed) return;
    if (Date.now() >= this.options.expiresAt) return this.close(true);
    if (this.idleAt !== null && Date.now() >= this.idleAt) return this.finish(this.onIdle);
    this.schedule();
  }

  private async finish(replacement?: Replacement, reply?: Click) {
    if (this.closed) return;
    try {
      const payload = replacement ? render(replacement) : disabledMessage(this.current.payload);
      await this.write(payload, reply);
    } finally {
      await this.close(true);
    }
  }

  detach() {
    return this.queue.run(() => this.close(false));
  }

  private async close(remove: boolean) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.options.remove();
    try {
      this.tree.dispose();
    } finally {
      if (remove) await this.persistence?.clear();
    }
  }
}
