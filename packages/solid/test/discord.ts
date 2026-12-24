import type { ComponentType } from "discord-api-types/v10";
import type {
  ViewClick,
  ViewDefinition,
  ViewHandle,
  ViewMessage,
  ViewResponse,
} from "harmonia.js/integrations";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { integration } from "../src/integration.js";

/** A Discord channel with one message, and the integration that renders it. */
export function discord(views: ViewDefinition[] = [], { resident = true } = {}) {
  const store = createMemoryStore();
  const sent: ViewMessage[] = [];
  const errors: unknown[] = [];
  const scheduled: number[] = [];
  const failure = { store: false, schedule: false, edit: false, deleted: false };
  const target = { channelId: "channel", messageId: "message" };
  const last = () => sent.at(-1)!;
  const json = () => JSON.stringify(last());
  function id(index = 0) {
    const match = json().match(/solid:[a-f0-9]{32}:[^"]+/g)?.[index];
    if (!match) throw new Error(`Missing control ${index} in ${json()}`);
    return match;
  }
  async function edit(message: ViewMessage) {
    if (failure.edit) throw new Error("Discord unavailable");
    if (failure.deleted) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
    sent.push(message);
  }
  function start(registered: ViewDefinition[]) {
    return integration.create({
      views: registered,
      resident,
      state: {
        ...store,
        async compareAndSet(...args) {
          if (failure.store) throw new Error("Store unavailable");
          return store.compareAndSet(...args);
        },
      },
      edit: (_, message) => edit(message),
      async schedule(_, deadline) {
        if (failure.schedule) throw new Error("Alarm unavailable");
        scheduled.push(deadline);
      },
      report: (cause) => errors.push(cause),
    });
  }
  let runtime = start(views);

  async function mount<View extends ViewResponse>(
    view: View,
    ephemeral = false,
    arrived?: () => void | Promise<void>,
  ) {
    const handle = await runtime.mount(view, {
      userId: "owner",
      createdAt: Date.now(),
      ephemeral,
      async send(message) {
        sent.push(message);
        await arrived?.();
        return target;
      },
      edit,
    });
    return handle as ViewHandle<View>;
  }

  /** Sends a click. The bot gets it on `dispatch()`, and the message can change before that. */
  function click(customId = id(), componentType: ComponentType = 2, values: string[] = []) {
    if (!json().includes(`"${customId}"`))
      throw new Error("Discord refuses clicks on controls that the message no longer has");
    const replies: string[] = [];
    const event: ViewClick = {
      ...target,
      interaction: {} as ViewClick["interaction"],
      customId,
      componentType,
      userId: "owner",
      values,
      update: edit,
      refuse: async (reason) => void replies.push(reason),
      tell: async (content) => void replies.push(content),
    };
    return { event, replies, dispatch: (to = runtime) => to.dispatch(event) };
  }

  return {
    store,
    sent,
    failure,
    errors,
    scheduled,
    mount,
    click,
    id,
    json,
    last,
    /** Another request or process that shares the store. */
    peer: (registered = views) => start(registered),
    wake: (id: string) => runtime.wake(id),
    [Symbol.asyncDispose]: () => runtime.detach(),
    async restart(registered = views) {
      await runtime.detach();
      runtime = start(registered);
    },
    async get<D extends ViewDefinition>(definition: D, id: string) {
      return (await runtime.get(definition, id)) as ViewHandle<D> | undefined;
    },
  };
}
