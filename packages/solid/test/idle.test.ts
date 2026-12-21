import { expect, test } from "bun:test";
import type { APIMessageTopLevelComponent } from "discord.js";
import { disableControls } from "../src/discord.js";
import { durable } from "../src/index.js";
import { counter, expiring } from "./fixtures.js";
import { discord } from "./discord.js";
import { readRecord, storeKey } from "../src/record.js";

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
  const definition = durable({ ...counter(() => cleaned++), idle: "0.02s" });
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ count: 9, visible: true }));
  await Bun.sleep(60);
  expect(cleaned).toBe(1);
  expect(bot.json()).toContain('"disabled":true');
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("idle views can supply a replacement", async () => {
  let cleaned = 0;
  const definition = expiring(() => cleaned++);
  await using bot = discord([definition]);
  await bot.mount(definition({ count: 0, visible: true }));
  await Bun.sleep(100);
  expect(cleaned).toBe(1);
  expect(bot.json()).toContain("Expired");
});

test("restoring an idle view disables its message before any render or pending delivery", async () => {
  const definition = durable({ ...counter(), idle: "10m" });
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ count: 9, visible: true }));
  const key = storeKey(handle.id);
  const record = readRecord((await bot.store.get(key))!);
  await bot.store.set(key, JSON.stringify({ ...record, idleAt: 0, pending: true }), null);
  const afterRestart = durable({
    ...definition,
    render() {
      throw new Error("Must not rerender");
    },
  });
  await bot.restart([afterRestart]);
  expect(await bot.get(afterRestart, handle.id)).toBeUndefined();
  expect(bot.sent).toHaveLength(2);
  expect(bot.json()).toContain('"disabled":true');
  expect(await bot.store.get(key)).toBeNull();
});
