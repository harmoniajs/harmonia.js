import assert from "node:assert/strict";
import { createSignal, onCleanup } from "solid-js";
import { Message, Text, ViewManager, render, view } from "@harmonia.js/solid";
import { createMemoryStore } from "harmonia.js/stores/memory";

assert.equal(
  render(() => Message({ children: Text({ children: "Hello" }) })).components[0].content,
  "Hello",
);
let update;
let cleaned = false;
const sent = [];
const definition = view({
  id: "smoke",
  state: { "~standard": { version: 1, vendor: "smoke", validate: (value) => ({ value }) } },
  render() {
    const [count, setCount] = createSignal(0);
    update = setCount;
    onCleanup(() => {
      cleaned = true;
    });
    return Message({
      children: Text({
        get children() {
          return count();
        },
      }),
    });
  },
});
const edit = async (_target, payload) => {
  sent.push(payload);
};
const manager = new ViewManager({ state: createMemoryStore(), edit });
const handle = await manager.mount(definition, {
  state: {},
  shared: true,
  transport: {
    edit,
    async send(payload) {
      sent.push(payload);
      return { channelId: "1", messageId: "2" };
    },
  },
});
update(2);
await handle.flush();
assert.equal(sent.at(-1).components[0].content, "2");
await handle.dispose();
assert.equal(cleaned, true);
