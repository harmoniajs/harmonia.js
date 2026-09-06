import { expect, test } from "bun:test";
import type { APIMessageTopLevelComponent } from "discord.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { disableControls } from "../src/discord.js";
import { view, ViewManager } from "../src/index.js";
import { counter } from "./fixtures.js";
import { parseSavedView } from "../src/persistence.js";

test("only changes disabled fields in nested controls", () => {
  const components: APIMessageTopLevelComponent[] = [
    {
      type: 17,
      accent_color: 123,
      spoiler: true,
      components: [
        { type: 10, content: "**Do not change** <@123>" },
        {
          type: 9,
          components: [{ type: 10, content: "Section" }],
          accessory: { type: 2, style: 1, custom_id: "finish", label: "Finish" },
        },
        { type: 1, components: [{ type: 2, style: 5, url: "https://example.com", label: "Open" }] },
        { type: 1, components: [{ type: 5, custom_id: "select" }] },
        { type: 13, file: { url: "attachment://report.txt" } },
      ],
    },
  ];
  const original = structuredClone(components);
  const disabled = disableControls(components);
  const expected = JSON.stringify(original)
    .replace('"label":"Finish"', '"label":"Finish","disabled":true')
    .replace('"label":"Open"', '"label":"Open","disabled":true')
    .replace('"custom_id":"select"', '"custom_id":"select","disabled":true');
  expect(disabled).toEqual(JSON.parse(expected));
  expect(components).toEqual(original);
});

test("default idle disables the displayed message and disposes the root", async () => {
  let cleaned = 0;
  let edits = 0;
  const disabled = Promise.withResolvers<void>();
  const store = createMemoryStore();
  const manager = new ViewManager({
    state: store,
    edit: async () => {
      edits++;
    },
    disable: async () => {
      disabled.resolve();
    },
  });
  const definition = view({ ...counter(() => cleaned++), idle: "0.02s" });
  const handle = await manager.mount(definition, {
    state: { count: 9, visible: true },
    shared: true,
    transport: {
      send: async () => ({ channelId: "channel", messageId: "message" }),
      edit: async () => {
        edits++;
      },
    },
  });
  await disabled.promise;
  await handle.flush();
  expect(cleaned).toBe(1);
  expect(edits).toBe(0);
  expect(await store.get(`harmonia:view:${handle.id}`)).toBeNull();
});

test("restoring an idle view disables its message before any render or pending delivery", async () => {
  const store = createMemoryStore();
  const manager = new ViewManager({ state: store, edit: async () => {}, disable: async () => {} });
  const definition = view({ ...counter(), durable: true, idle: "10m" });
  const handle = await manager.mount(definition, {
    state: { count: 9, visible: true },
    shared: true,
    transport: {
      send: async () => ({ channelId: "channel", messageId: "message" }),
      edit: async () => {},
    },
  });
  await manager.detach();
  const key = `harmonia:view:${handle.id}`;
  const record = parseSavedView((await store.get(key))!);
  await store.set(key, JSON.stringify({ ...record, idleAt: 0, pending: true }), null);
  let disabled = false;
  const restored = new ViewManager({
    state: store,
    edit: async () => {
      throw new Error("Must not deliver pending state");
    },
    disable: async () => {
      disabled = true;
    },
  });
  const afterRestart = view({
    ...definition,
    render() {
      throw new Error("Must not rerender");
    },
  });
  expect(await restored.restore(handle.id, afterRestart)).toBeUndefined();
  expect(disabled).toBe(true);
  expect(await store.get(key)).toBeNull();
});
