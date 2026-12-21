import { Events, type Client, type Interaction } from "discord.js";
import { Session, type SessionBase } from "./session.js";
import type { MountOptions, ViewManagerOptions, ViewTransport } from "./transport.js";
import { validateDefinition, type ViewDefinition, type ViewHandle } from "./definition.js";
import { parseSavedView, validateState, type SavedView } from "./persistence.js";
import { elapsed, milliseconds } from "./lifecycle.js";
import { notify } from "./interaction.js";

export { view } from "./definition.js";
export type { ViewContext, ViewOptions, ViewDefinition, ViewHandle } from "./definition.js";
export { interactionTransport } from "./transport.js";
export type {
  MessageTarget,
  ViewTransport,
  MountOptions,
  ViewManagerOptions,
} from "./transport.js";

export class ViewManager {
  private readonly definitions = new Map<string, ViewDefinition<any>>();
  private readonly sessions = new Map<string, SessionBase>();
  private readonly restoring = new Map<string, Promise<SessionBase | undefined>>();
  private detachListener?: () => void;

  constructor(private readonly options: ViewManagerOptions) {}

  register<State extends object>(definition: ViewDefinition<State>): this {
    validateDefinition(definition);
    const previous = this.definitions.get(definition.id);
    if (previous && previous !== definition)
      throw new Error(`Duplicate view definition: ${definition.id}`);
    this.definitions.set(definition.id, definition);
    return this;
  }

  async mount<State extends object>(
    definition: ViewDefinition<State>,
    options: MountOptions<State>,
  ): Promise<ViewHandle<State>> {
    this.register(definition);
    const durable = options.durable ?? definition.durable ?? false;
    const disable = durable
      ? this.options.disable
      : (options.transport.disable ?? this.options.disable);
    if (definition.idle && !definition.onIdle && !disable)
      throw new Error("Idle expiry requires a transport that can disable the displayed controls");
    if ((options.shared === true) === (options.ownerId !== undefined))
      throw new Error("Supply ownerId or shared: true");
    const lifetime = options.lifetime === undefined ? 86_400_000 : options.lifetime;
    if (lifetime !== null) milliseconds(lifetime);
    let expiresAt = lifetime === null ? null : Date.now() + lifetime;
    if (!durable && options.transport.expiresAt !== undefined) {
      expiresAt = Math.min(expiresAt ?? Infinity, options.transport.expiresAt);
      if (expiresAt <= Date.now()) throw new Error("View transport has expired");
    }
    const record: SavedView = {
      id: crypto.randomUUID().replaceAll("-", ""),
      definitionId: definition.id,
      version: definition.version ?? 1,
      state: await validateState(definition.state, options.state),
      ownerId: options.ownerId,
      shared: options.shared === true,
      durable,
      expiresAt,
      idleAt: definition.idle ? Date.now() + milliseconds(definition.idle) : null,
      revision: 0,
      pending: false,
    };
    const session = this.createSession(
      definition,
      record,
      durable ? this.options.edit : options.transport.edit,
      disable,
    );
    try {
      record.target = await options.transport.send(session.initial());
      await session.start();
      this.sessions.set(record.id, session);
      return session.handle;
    } catch (error) {
      await session.close(true);
      throw error;
    }
  }

  async restore<State extends object>(
    id: string,
    definition: ViewDefinition<State>,
  ): Promise<ViewHandle<State> | undefined> {
    this.register(definition);
    const session = await this.load(id);
    if (!session) return undefined;
    if (session.definition !== definition)
      throw new Error("View definition does not match saved instance");
    return session.handle;
  }

  private createSession<State extends object>(
    definition: ViewDefinition<State>,
    record: SavedView,
    edit: ViewTransport["edit"],
    disable = this.options.disable,
  ) {
    return new Session(
      definition,
      record,
      this.options.state,
      edit,
      (error) => this.report(error, record.id),
      () => this.sessions.delete(record.id),
      disable,
    );
  }

  private async load(id: string): Promise<SessionBase | undefined> {
    const existing = this.sessions.get(id);
    if (existing) return existing;
    const pending = this.restoring.get(id);
    if (pending) return pending;
    const task = this.restoreSession(id);
    this.restoring.set(id, task);
    try {
      return await task;
    } finally {
      this.restoring.delete(id);
    }
  }

  private async restoreSession(id: string): Promise<SessionBase | undefined> {
    const encoded = await this.options.state.get(`harmonia:view:${id}`);
    if (!encoded) return undefined;
    const record = parseSavedView(encoded);
    if (record.id !== id || !record.durable || elapsed(record.expiresAt)) return undefined;
    const definition = this.definitions.get(record.definitionId);
    if (!definition || record.version !== (definition.version ?? 1)) return undefined;
    if (elapsed(record.idleAt) && !definition.onIdle) {
      if (!this.options.disable || !record.target)
        throw new Error("Cannot disable the saved view message");
      await this.options.disable(record.target);
      await this.options.state.delete(`harmonia:view:${id}`);
      return undefined;
    }
    record.state = await validateState(definition.state, record.state);
    const session = this.createSession(definition, record, this.options.edit);
    try {
      session.initial();
      await session.start();
      this.sessions.set(id, session);
      return session;
    } catch (error) {
      await session.close(false);
      throw error;
    }
  }

  async dispatch(interaction: Interaction): Promise<boolean> {
    if (!interaction.isMessageComponent() || !interaction.customId.startsWith("hv:")) return false;
    const match = /^hv:([a-f0-9]{32}):(\d+):([A-Za-z0-9_-]{1,32})$/.exec(interaction.customId);
    const unavailable = () => notify(interaction, "This interaction is no longer available.");
    if (!match) {
      await unavailable();
      return true;
    }
    const [, id = "", revision = "", action = ""] = match;
    try {
      const session = await this.load(id);
      if (!session || !(await session.dispatch(action, Number(revision), interaction)))
        await unavailable();
    } catch (error) {
      this.report(error, id);
      await notify(interaction, "This view could not be updated.");
    }
    return true;
  }

  attach(client: Client): () => Promise<void> {
    if (this.detachListener) throw new Error("ViewManager is already attached");
    const listener = (interaction: Interaction) => {
      void this.dispatch(interaction).catch((error) => this.report(error));
    };
    client.on(Events.InteractionCreate, listener);
    this.detachListener = () => client.off(Events.InteractionCreate, listener);
    return () => this.detach();
  }

  async detach(): Promise<void> {
    this.detachListener?.();
    this.detachListener = undefined;
    const restoring = await Promise.allSettled(this.restoring.values());
    const closing = await Promise.allSettled(
      [...this.sessions.values()].map((session) => session.close(false)),
    );
    const errors = [...restoring, ...closing]
      .filter((result) => result.status === "rejected")
      .map((result) => result.reason);
    if (errors.length) throw new AggregateError(errors, "View cleanup failed");
  }

  private report<Failure>(error: Failure, id?: string): void {
    try {
      if (this.options.onError)
        this.options.onError(
          error instanceof Error ? error : new Error(String(error), { cause: error }),
          id,
        );
      else console.error("Harmonia view failed", id, error);
    } catch (reportError) {
      console.error("Harmonia view error handler failed", id, { error, reportError });
    }
  }
}
