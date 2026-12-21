import type {
  Integration,
  IntegrationContext,
  IntegrationRuntime,
  ViewMountContext,
  ViewResponse,
} from "harmonia.js";
import {
  acknowledge,
  disableControls,
  isPrivate,
  messageAt,
  parseCustomId,
  unavailable,
} from "./discord.js";
import { readRecord, storeKey } from "./record.js";
import { render } from "./serialize.js";
import { openSession, type Session } from "./session.js";
import type { DurableView, Request } from "./view.js";

export const integration: Integration = { name: "solid", create };

function create(app: IntegrationContext): IntegrationRuntime {
  const definitions = new Map(app.views.map((view) => [view.id, view as DurableView<object>]));
  const sessions = new Map<string, Promise<Session | undefined>>();
  let detached = false;

  function report(cause: unknown) {
    const error = cause instanceof Error ? cause : new Error(String(cause), { cause });
    app.log.error({ error }, "Solid view failed");
  }

  function options(id: string, owner: string | null, expiresAt: number) {
    return { id, owner, expiresAt, app, report, remove: () => sessions.delete(id) };
  }

  function mount(id: string, view: ViewResponse, context: ViewMountContext) {
    const request = view as ViewResponse & Request;
    const owner = view.options.shared ? null : context.interaction.user.id;
    if ("live" in request) {
      const expiresAt = context.interaction.createdTimestamp + 15 * 60_000;
      return openSession(options(id, owner, expiresAt), request, context);
    }
    const { definition } = request;
    if (definitions.get(definition.id) !== definition)
      throw new Error(`Register ${definition.id} in module.views before using it`);
    if (isPrivate(context)) throw new Error("Durable views require a public message");
    return openSession(options(id, owner, Date.now() + 86_400_000), request, context);
  }

  async function restore(id: string) {
    const encoded = await app.state.get(storeKey(id));
    const record = encoded && readRecord(encoded);
    if (!record || record.expiresAt <= Date.now()) return;
    const definition = definitions.get(record.definition);
    if (!definition || definition.version !== record.version) return;
    if (record.idleAt !== null && record.idleAt <= Date.now()) {
      const message = await messageAt(app.client, record);
      const replacement = definition.onIdle
        ? render(definition.onIdle)
        : {
            components: disableControls(message.components.map((item) => item.toJSON())),
            allowedMentions: { parse: [] },
          };
      await message.edit(replacement);
      await app.state.delete(storeKey(id));
      return;
    }
    return openSession(
      options(id, record.owner, record.expiresAt),
      { definition, initial: record.state },
      record,
    );
  }

  // Cache the promise so simultaneous lookups and clicks share one root, even during restore.
  async function track<T extends Session | undefined>(id: string, opening: Promise<T>): Promise<T> {
    sessions.set(id, opening);
    let session;
    try {
      session = await opening;
      return session;
    } finally {
      if (!session) sessions.delete(id);
    }
  }

  function load(id: string) {
    if (detached) throw new Error("Harmonia has detached");
    return sessions.get(id) ?? track(id, restore(id));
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
      return session?.definition === definition ? session.handle : undefined;
    },
    async dispatch(interaction) {
      if (!interaction.isMessageComponent() || !interaction.customId.startsWith("hv:"))
        return false;
      const reply = acknowledge(interaction);
      try {
        const action = parseCustomId(interaction.customId);
        const session = action && (await load(action.id));
        if (action && session) await session.dispatch(reply, action.revision, action.index);
        else await reply.tell(unavailable);
      } catch (error) {
        report(error);
        await reply.tell("This view could not be updated.").catch(report);
      }
      return true;
    },
    async detach() {
      detached = true;
      await Promise.all([...sessions.values()].map(async (task) => (await task)?.detach()));
    },
  };
}
