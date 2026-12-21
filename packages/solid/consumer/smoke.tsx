import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type {
  ChatInputCommandInteraction,
  Client,
  InteractionEditReplyOptions,
  InteractionReplyOptions,
} from "discord.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { createSignal, onCleanup } from "solid-js";
import { Bold, Text, render, view } from "@harmonia.js/solid";

assert.deepEqual(render(() => <Bold>Hello</Bold>).components, [{ type: 10, content: "**Hello**" }]);

let cleaned = false;
let update!: (value: number) => void;
const response = view(() => {
  const [count, setCount] = createSignal(0);
  update = setCount;
  onCleanup(() => {
    cleaned = true;
  });
  return <Text>Count: {count()}</Text>;
});
const runtime = response.integration.create({
  views: [],
  log: console,
  state: createMemoryStore(),
  client: new EventEmitter() as Client,
});
const edited = Promise.withResolvers<InteractionEditReplyOptions>();
await runtime.mount(response, {
  interaction: {
    user: { id: "owner" },
    createdTimestamp: Date.now(),
    reply: async (_payload: InteractionReplyOptions): Promise<any> => ({
      resource: { message: { channelId: "channel", id: "message" } },
    }),
    editReply: async (payload: InteractionEditReplyOptions): Promise<any> =>
      edited.resolve(payload),
  } as ChatInputCommandInteraction,
});
update(2);
assert.deepEqual((await edited.promise).components, [{ type: 10, content: "Count: 2" }]);
await runtime.detach();
assert.equal(cleaned, true);
