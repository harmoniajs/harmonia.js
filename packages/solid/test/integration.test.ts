import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { type Client, Events, type InteractionReplyOptions } from "discord.js";
import { command, defineModule, Harmonia } from "harmonia.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { solid } from "../src/index.js";
import { counter } from "./fixtures.js";

test("returns a callable view from a command and gets a typed handle through the app", async () => {
  const definition = counter();
  const sent = Promise.withResolvers<InteractionReplyOptions>();
  const mounted = Promise.withResolvers<string>();
  const memory = createMemoryStore();
  const store = {
    ...memory,
    async set(key: string, value: string, lifetime: number | null) {
      await memory.set(key, value, lifetime);
      mounted.resolve(key.slice("harmonia:view:".length));
    },
  };
  const app = new Harmonia({
    state: store,
    integrations: [solid()],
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
  // SAFETY: this test uses only the client's EventEmitter interface.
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
  const saved = await memory.get(`harmonia:view:${id}`);
  expect(JSON.parse(saved!).expiresAt).toBe(fixture.createdTimestamp + 15 * 60_000);
  await Bun.sleep(0);
  const handle = await app.views.get(definition, id);
  expect(handle?.state.count).toBe(3);
  await handle?.setState({ count: 4 });
  expect(handle?.state.count).toBe(4);
  await detach();
});
