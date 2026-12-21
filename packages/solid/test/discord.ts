import { EventEmitter } from "node:events";
import type { Client, InteractionReplyOptions, StringSelectMenuInteraction } from "discord.js";
import type { ViewDefinition, ViewHandle, ViewResponse } from "harmonia.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import type { MessagePayload } from "../src/index.js";
import { integration } from "../src/integration.js";

export function discord(views: ViewDefinition[] = []) {
  const store = createMemoryStore();
  const sent: MessagePayload[] = [];
  const errors: unknown[] = [];
  const failure = { store: false, edit: false };
  const address = { channelId: "channel", id: "message" };
  const last = () => sent.at(-1)!;
  const json = () => JSON.stringify(last());
  function id(index = 0) {
    const match = json().match(/hv:[a-f0-9]{32}:\d+:\d+/g)?.[index];
    if (!match) throw new Error(`Missing control ${index} in ${json()}`);
    return match;
  }
  async function edit(payload: MessagePayload): Promise<any> {
    if (failure.edit) throw new Error("Discord unavailable");
    sent.push(payload);
    return address;
  }
  const channel = {
    isTextBased: () => true,
    messages: {
      fetch: async () => ({
        edit,
        components: last().components.map((component) => ({ toJSON: () => component })),
      }),
    },
  };
  const client = new EventEmitter() as Client;
  Object.assign(client, { channels: { fetch: async () => channel } });
  function start(registered: ViewDefinition[]) {
    return integration.create({
      client,
      views: registered,
      state: {
        ...store,
        async set(key, value, lifetime) {
          if (failure.store) throw new Error("Store unavailable");
          await store.set(key, value, lifetime);
        },
      },
      log: { debug() {}, info() {}, warn() {}, error: (data) => errors.push(data) },
    });
  }
  let runtime = start(views);
  const detach = () => runtime.detach();

  async function mount<V extends ViewResponse>(
    view: V,
    ephemeral = false,
    beforeReply?: Promise<void>,
  ) {
    const interaction = {
      user: { id: "owner" },
      channelId: address.channelId,
      createdTimestamp: Date.now(),
      isMessageComponent: () => false,
      async reply(payload: MessagePayload): Promise<any> {
        sent.push(payload);
        await beforeReply;
        return { resource: { message: address } };
      },
      editReply: edit,
    } as StringSelectMenuInteraction;
    return (await runtime.mount(view, { interaction, ephemeral })) as ViewHandle<V>;
  }

  function click(customId = id(), componentType = 2, values: string[] = []) {
    const replies: InteractionReplyOptions[] = [];
    const interaction = {
      customId,
      componentType,
      values,
      user: { id: "owner" },
      createdTimestamp: Date.now(),
      message: { ...address },
      channelId: address.channelId,
      deferred: false,
      replied: false,
      isMessageComponent: () => true,
      isAnySelectMenu: () => componentType !== 2,
      deferUpdate: async (): Promise<any> => {
        interaction.deferred = true;
      },
      update: async (payload: MessagePayload): Promise<any> => {
        await edit(payload);
        interaction.replied = true;
      },
      editReply: edit,
      reply: async (payload: InteractionReplyOptions): Promise<any> => {
        replies.push(payload);
        interaction.replied = true;
      },
      followUp: async (payload: InteractionReplyOptions): Promise<any> => {
        replies.push(payload);
      },
    };
    const dispatch = () => runtime.dispatch(interaction as StringSelectMenuInteraction);
    return { interaction, dispatch, replies };
  }

  return {
    store,
    sent,
    failure,
    errors,
    mount,
    click,
    id,
    json,
    last,
    [Symbol.asyncDispose]: detach,
    async restart(registered = views) {
      await detach();
      runtime = start(registered);
    },
    async get<D extends ViewDefinition>(definition: D, id: string) {
      return (await runtime.get(definition, id)) as ViewHandle<D> | undefined;
    },
  };
}
