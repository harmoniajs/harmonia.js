import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { type Client, Events, type InteractionReplyOptions } from "discord.js";
import { command, defineModule, Harmonia } from "harmonia.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { counter, slowCounter } from "./fixtures.js";
import { storeKey } from "../src/record.js";

test("a live response starts the runtime and routes clicks without registration", async () => {
  const live = command({
    name: "live",
    description: "Live counter",
    run: () => slowCounter(Promise.resolve()),
  });
  const client = new EventEmitter();
  const app = new Harmonia({
    state: createMemoryStore(),
    modules: [defineModule({ commands: [live] })],
  });
  const detach = await app.attach(client as Client);
  const sent = Promise.withResolvers<string>();
  const edited = Promise.withResolvers<string>();
  const user = { id: "owner" };
  const message = { id: "message", channelId: "channel" };
  client.emit(Events.InteractionCreate, {
    user,
    commandName: "live",
    createdTimestamp: Date.now(),
    isAutocomplete: () => false,
    isChatInputCommand: () => true,
    isRepliable: () => true,
    isMessageComponent: () => false,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null },
    async reply(payload: InteractionReplyOptions) {
      sent.resolve(JSON.stringify(payload));
      return { resource: { message } };
    },
  });
  const customId = (await sent.promise).match(/solid:[a-f0-9]{32}:\d+:\d+/)?.[0];
  expect(customId).toBeDefined();
  client.emit(Events.InteractionCreate, {
    user,
    message,
    channelId: "channel",
    componentType: 2,
    customId,
    createdTimestamp: Date.now(),
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => false,
    isMessageComponent: () => true,
    isAnySelectMenu: () => false,
    async update(payload: InteractionReplyOptions) {
      edited.resolve(JSON.stringify(payload));
    },
  });
  expect(await edited.promise).toContain("Wait 1");
  await detach();
});

test("returns a callable view from a command and gets a typed handle through the app", async () => {
  const definition = counter();
  const sent = Promise.withResolvers<InteractionReplyOptions>();
  const mounted = Promise.withResolvers<string>();
  const memory = createMemoryStore();
  const store = {
    ...memory,
    async compareAndSet(...args: Parameters<typeof memory.compareAndSet>) {
      const saved = await memory.compareAndSet(...args);
      mounted.resolve(args[0].slice(storeKey("").length));
      return saved;
    },
  };
  const app = new Harmonia({
    state: store,
    modules: [
      defineModule({
        views: [definition],
        commands: [
          command({
            name: "count",
            description: "Counter",
            run: () => definition({ count: 3, visible: true }),
          }),
        ],
      }),
    ],
  });
  const emitter = new EventEmitter();
  const client = emitter as Client;
  const detach = await app.attach(client);
  const fixture = {
    id: "interaction",
    createdTimestamp: Date.now() - 60_000,
    commandName: "count",
    user: { id: "owner" },
    replied: false,
    deferred: false,
    isMessageComponent: () => false,
    isAutocomplete: () => false,
    isChatInputCommand: () => true,
    isRepliable: () => true,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null },
    async reply(payload: InteractionReplyOptions): Promise<any> {
      fixture.replied = true;
      sent.resolve(payload);
    },
    async fetchReply(): Promise<any> {
      return { channelId: "channel", id: "message" };
    },
    async editReply(): Promise<any> {},
  };
  emitter.emit(Events.InteractionCreate, fixture);
  expect(JSON.stringify(await sent.promise)).toContain("**Counter:** 3 / 6");
  const id = await mounted.promise;
  const saved = await memory.get(storeKey(id));
  expect(JSON.parse(saved!).expiresAt).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  const handle = await app.views.get(definition, id);
  expect(handle?.state.count).toBe(3);
  await handle?.setState((draft) => {
    draft.count = 4;
  });
  expect(handle?.state.count).toBe(4);
  await detach();
});
