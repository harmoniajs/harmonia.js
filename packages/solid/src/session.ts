/* eslint-disable anti-slop/no-runtime-typeof -- Persisted records are an external data boundary. */
import { runWithOwner, batch, type Owner } from "solid-js";
import { reconcile, unwrap, type SetStoreFunction, type Store } from "solid-js/store";
import {
  MessageFlags,
  type InteractionReplyOptions,
  type MessageComponentInteraction,
} from "discord.js";
import type { StateStore } from "harmonia.js";
import type { Element } from "./renderer.js";
import { createTree } from "./renderer.js";
import { render, serialize, type RenderAction } from "./serialize.js";
import { clone, validateState, type SavedView } from "./persistence.js";
import { ActionQueue, DeadlineTimer, elapsed, milliseconds } from "./lifecycle.js";
import { accepts } from "./interaction.js";
import { createViewRoot } from "./view-root.js";
import { type ViewDefinition, type ViewHandle } from "./definition.js";
import type { ViewTransport } from "./transport.js";

export interface SessionBase {
  readonly definition: ViewDefinition<any>;
  readonly handle: ViewHandle<any>;
  close(remove: boolean): Promise<void>;
  dispatch(
    action: string,
    revision: number,
    interaction: MessageComponentInteraction,
  ): Promise<boolean>;
}

export class Session<State extends object> implements SessionBase {
  readonly handle: ViewHandle<State>;
  readonly definition: ViewDefinition<State>;
  private readonly record: SavedView;
  private readonly store: StateStore;
  private readonly edit: ViewTransport["edit"];
  private readonly report: <Failure>(error: Failure) => void;
  private readonly removed: () => void;
  private readonly disable?: ViewTransport["disable"];
  private readonly state: Store<State>;
  private readonly set: SetStoreFunction<State>;
  private readonly tree: ReturnType<typeof createTree>;
  private readonly owner: Owner | null;
  private readonly cleanup: () => void;
  private actions = new Map<string, RenderAction>();
  private readonly queue = new ActionQueue();
  private readonly timer = new DeadlineTimer();
  private dirty = false;
  private ready = false;
  private closed = false;
  private mutating = false;
  private scheduled = false;
  private lastPayload = "";
  private commits = 0;
  private ending?: { replacement?: () => Element };

  constructor(
    definition: ViewDefinition<State>,
    record: SavedView,
    store: StateStore,
    edit: ViewTransport["edit"],
    report: <Failure>(error: Failure) => void,
    removed: () => void,
    disable?: ViewTransport["disable"],
  ) {
    this.definition = definition;
    this.record = record;
    this.store = store;
    this.edit = edit;
    this.report = report;
    this.removed = removed;
    this.disable = disable;
    // SAFETY: mount and restore validate record.state against this definition before construction.
    const root = createViewRoot(definition, clone(record.state) as State, {
      changed: () => this.changed(),
      assertAction: () => {
        if (!this.mutating) throw new Error("Use a view action or its handle to change a view");
      },
      end: (replacement) => {
        this.ending = { replacement };
      },
    });
    this.state = root.state;
    this.set = root.set;
    this.tree = root.tree;
    this.owner = root.owner;
    this.cleanup = root.dispose;
    this.handle = {
      id: record.id,
      state: this.state,
      setState: (update) =>
        this.transaction(async () => {
          if (typeof update === "function") await update(this.set, this.state);
          else this.set(reconcile({ ...unwrap(this.state), ...update }));
        }),
      flush: () => this.enqueue(() => this.flush()),
      end: (replacement) =>
        this.enqueue(async () => {
          if (this.closed) return;
          const payload = render(replacement);
          await this.finish(true);
          if (record.target) await this.edit(record.target, payload);
        }),
      dispose: () => this.close(true),
    };
  }

  initial(): InteractionReplyOptions {
    this.actions = new Map();
    const payload = this.payload(this.record.revision, this.actions);
    this.lastPayload = this.record.pending ? "" : JSON.stringify(payload);
    this.dirty = false;
    return payload;
  }

  async start(): Promise<void> {
    await this.persist();
    this.ready = true;
    this.scheduleTimer();
    if (this.record.pending) await this.flush();
    if (this.dirty) this.changed();
  }

  private payload(revision: number, actions: Map<string, RenderAction>): InteractionReplyOptions {
    return serialize(this.tree.root, {
      actions,
      customId: (action) => `hv:${this.record.id}:${revision}:${action}`,
    });
  }

  private changed(): void {
    this.dirty = true;
    if (!this.ready || this.closed || this.mutating || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      void this.enqueue(() => this.flush()).catch(this.report);
    });
  }

  private enqueue<Value>(operation: () => Promise<Value>): Promise<Value> {
    return this.queue.run(operation);
  }

  private async persist(): Promise<void> {
    const lifetime = this.record.expiresAt === null ? null : this.record.expiresAt - Date.now();
    if (lifetime !== null && lifetime <= 0) throw new Error("View expired");
    await this.store.set(`harmonia:view:${this.record.id}`, JSON.stringify(this.record), lifetime);
    this.commits++;
  }

  private transaction(operation: () => void | Promise<void>): Promise<void> {
    return this.enqueue(async () => {
      if (this.closed) throw new Error("View is disposed");
      const before = clone(unwrap(this.state));
      const beforeCommits = this.commits;
      const beforeIdle = this.record.idleAt;
      this.mutating = true;
      try {
        await runWithOwner(this.owner, operation);
        const value = await validateState(this.definition.state, unwrap(this.state));
        batch(() => this.set(reconcile(value)));
        this.record.state = value;
        this.mutating = false;
        if (this.ending) {
          const replacement = this.ending.replacement;
          this.ending = undefined;
          const payload = replacement ? render(replacement) : undefined;
          await this.finish(true);
          if (payload && this.record.target) await this.edit(this.record.target, payload);
          return;
        }
        await this.flush();
      } catch (error) {
        this.ending = undefined;
        if (!this.closed && this.commits === beforeCommits) {
          batch(() => this.set(reconcile(before)));
          this.record.state = before;
          this.record.idleAt = beforeIdle;
          this.scheduleTimer();
        }
        throw error;
      } finally {
        this.mutating = false;
      }
    });
  }

  private async flush(): Promise<void> {
    if (this.closed || !this.ready) return;
    const nextActions = new Map<string, RenderAction>();
    const candidate = this.payload(this.record.revision, nextActions);
    if (!this.record.pending && JSON.stringify(candidate) === this.lastPayload) {
      await this.persist();
      this.actions = nextActions;
      this.dirty = false;
      return;
    }
    const previousRevision = this.record.revision;
    const previousPending = this.record.pending;
    if (!this.record.pending) this.record.revision++;
    this.record.pending = true;
    const actions = new Map<string, RenderAction>();
    const payload = this.payload(this.record.revision, actions);
    try {
      await this.persist();
    } catch (error) {
      this.record.revision = previousRevision;
      this.record.pending = previousPending;
      throw error;
    }
    this.actions = actions;
    if (!this.record.target) throw new Error("View message has not been sent");
    await this.edit(this.record.target, payload);
    this.record.pending = false;
    try {
      await this.persist();
    } catch (error) {
      this.record.pending = true;
      throw error;
    }
    this.lastPayload = JSON.stringify(payload);
    this.dirty = false;
  }

  async dispatch(
    action: string,
    revision: number,
    interaction: MessageComponentInteraction,
  ): Promise<boolean> {
    const record = this.record;
    if (
      this.closed ||
      !record.target ||
      interaction.message.id !== record.target.messageId ||
      interaction.channelId !== record.target.channelId
    )
      return false;
    if (
      (record.expiresAt !== null && Date.now() >= record.expiresAt) ||
      (record.idleAt !== null && Date.now() >= record.idleAt)
    )
      return false;
    if (!record.shared && record.ownerId !== interaction.user.id) {
      await interaction.reply({
        content: "This interaction belongs to someone else.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    // Acknowledge before waiting for another action, which can take longer than Discord's deadline.
    await interaction.deferUpdate();
    // Authorization and action lookup are repeated inside the queue after earlier updates finish.
    let accepted = false;
    return this.transaction(async () => {
      const record = this.record;
      if (
        !record.target ||
        interaction.message.id !== record.target.messageId ||
        interaction.channelId !== record.target.channelId ||
        revision !== record.revision ||
        (record.expiresAt !== null && Date.now() >= record.expiresAt) ||
        (record.idleAt !== null && Date.now() >= record.idleAt)
      )
        return;
      const registered = this.actions.get(action);
      if (!registered || !accepts(registered, interaction)) return;
      const values = interaction.isAnySelectMenu() ? interaction.values : [];
      accepted = true;
      record.idleAt = this.definition.idle ? Date.now() + milliseconds(this.definition.idle) : null;
      this.scheduleTimer();
      await registered.handler({ interaction, values });
    }).then(() => accepted);
  }

  private scheduleTimer(): void {
    this.timer.clear();
    if (this.closed) return;
    this.timer.schedule([this.record.expiresAt, this.record.idleAt], () => {
      if (elapsed(this.record.expiresAt)) void this.close(true).catch(this.report);
      else if (this.definition.onIdle)
        void Promise.resolve()
          .then(() => this.definition.onIdle?.(this.handle))
          .catch(this.report);
      else void this.expireIdle().catch(this.report);
    });
  }

  private expireIdle(): Promise<void> {
    return this.enqueue(async () => {
      if (this.closed || !elapsed(this.record.idleAt)) return;
      try {
        if (this.record.target && this.disable) await this.disable(this.record.target);
      } finally {
        await this.finish(true);
      }
    });
  }

  close(remove: boolean): Promise<void> {
    return this.enqueue(() => this.finish(remove));
  }

  private async finish(remove: boolean): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.timer.clear();
    const errors = [];
    try {
      if (remove || !this.record.durable)
        await this.store.delete(`harmonia:view:${this.record.id}`);
    } catch (error) {
      errors.push(error);
    }
    try {
      this.tree.dispose();
    } catch (error) {
      errors.push(error);
    }
    try {
      this.cleanup();
    } catch (error) {
      errors.push(error);
    }
    this.removed();
    this.actions.clear();
    if (errors.length) throw new AggregateError(errors, "View cleanup failed");
  }
}
