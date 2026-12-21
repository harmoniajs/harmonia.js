import assert from "node:assert/strict";
import type { ViewMessage } from "harmonia.js/integrations";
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
const edited = Promise.withResolvers<ViewMessage>();
const edit = async (message: ViewMessage) => edited.resolve(message);
const runtime = response.integration.create({
  views: [],
  state: createMemoryStore(),
  resident: true,
  edit: (_, message) => edit(message),
  report: (cause) => edited.reject(cause),
});
await runtime.mount(response, {
  userId: "owner",
  createdAt: Date.now(),
  ephemeral: false,
  send: async () => ({ channelId: "channel", messageId: "message" }),
  edit,
});
update(2);
assert.deepEqual((await edited.promise).components, [{ type: 10, content: "Count: 2" }]);
await runtime.detach();
assert.equal(cleaned, true);
