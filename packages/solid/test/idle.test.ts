import { expect, test } from "bun:test";
import type { APIMessageTopLevelComponent } from "discord-api-types/v10";
import { disabled } from "../src/discord.js";
import { durable } from "../src/index.js";
import { counter, expiring } from "./fixtures.js";
import { discord } from "./discord.js";
import { storeKey } from "../src/record.js";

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
  const result = disabled({ flags: 32768, components, allowedMentions: {} }).components;
  const expected = JSON.stringify(original)
    .replace('"label":"Finish"', '"label":"Finish","disabled":true')
    .replace('"label":"Open"', '"label":"Open","disabled":true')
    .replace('"custom_id":"select"', '"custom_id":"select","disabled":true');
  expect(result).toEqual(JSON.parse(expected));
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

test("an idle view expires on lookup, on wake or on the next click", async () => {
  const definition = expiring(() => {});
  await using bot = discord([definition], { resident: false });
  async function idle() {
    const handle = await bot.mount(definition({ count: 0, visible: true }));
    const click = bot.click();
    await bot.restart();
    await Bun.sleep(60);
    return { ...handle, click };
  }
  const lookup = await idle();
  expect(await bot.get(definition, lookup.id)).toBeUndefined();
  expect(bot.json()).toContain("Expired");

  const alarm = await idle();
  await bot.wake(alarm.id);
  expect(bot.json()).toContain("Expired");
  expect(await bot.store.get(storeKey(alarm.id))).toBeNull();

  const late = await idle();
  await late.click.dispatch();
  expect(bot.json()).toContain("Expired");
  expect(late.click.replies).toEqual([]);
});

test("an early wake asks the host for the current deadline", async () => {
  const definition = durable({ ...counter(), idle: "10m" });
  await using bot = discord([definition], { resident: false });
  const handle = await bot.mount(definition({ count: 0, visible: true }));
  await bot.click().dispatch();
  await bot.restart();
  await bot.wake(handle.id);
  expect(bot.scheduled).toHaveLength(3);
  expect(bot.scheduled[2]).toBe(bot.scheduled[1]!);
  expect(bot.sent).toHaveLength(2);
});

test("a private durable view works without idle", async () => {
  const definition = counter();
  const expires = durable({ ...counter(), id: "expires", idle: "10m" });
  await using bot = discord([definition, expires]);
  const initial = { count: 0, visible: true };
  await expect(bot.mount(expires(initial), true)).rejects.toThrow("public message");
  await bot.mount(definition(initial), true);
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 1 / 2");
});
