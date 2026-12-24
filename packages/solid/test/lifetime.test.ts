import { afterEach, beforeEach, expect, jest, spyOn, test } from "bun:test";
import { durable } from "../src/index.js";
import { storeKey } from "../src/record.js";
import { discord } from "./discord.js";
import { counter } from "./fixtures.js";

const initial = { count: 0, visible: true };
const hour = 60 * 60_000;
const day = 24 * hour;

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

/** Lets time pass, a day at a time so that whatever a timer starts can finish. */
async function pass(time: number) {
  for (let left = time; left > 0; left -= day) {
    jest.advanceTimersByTime(Math.min(left, day));
    for (let turn = 0; turn < 50; turn++) await Promise.resolve();
  }
}

test("a durable view works for 24 hours by default", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await pass(day - 1);
  expect(await bot.get(definition, handle.id)).toBeDefined();
  await pass(1);
  expect(await bot.get(definition, handle.id)).toBeUndefined();
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("a view lasts as long as its lifetime", async () => {
  const definition = durable({ ...counter(), lifetime: "60d" });
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await pass(60 * day - 1);
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  await pass(1);
  const late = bot.click();
  await late.dispatch();
  expect(late.replies).toEqual(["This interaction is no longer available."]);
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("a view without an end keeps working, even after a restart", async () => {
  const definition = durable({ ...counter(), lifetime: null });
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  await pass(400 * day);
  await bot.click().dispatch();
  await bot.restart();
  await pass(400 * day);
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 2 / 4");
  expect(bot.errors).toEqual([]);
});

test("a view that nobody used for a day only stays in the store", async () => {
  let cleaned = 0;
  const definition = durable({ ...counter(() => cleaned++), lifetime: null });
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await pass(day - hour);
  await bot.click().dispatch();
  await pass(day - hour);
  expect(await bot.get(definition, handle.id)).toBeDefined();
  await pass(day - hour);
  expect(cleaned).toBe(0);
  await pass(hour);
  expect(cleaned).toBe(1);
  await expect(handle.setState((draft) => draft.count++)).rejects.toThrow("out of date");
  await expect(handle.end()).rejects.toThrow("out of date");

  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 2 / 4");
});

test("a long idle time ends the view when it's up, and not before", async () => {
  using timers = spyOn(globalThis, "setTimeout");
  const definition = durable({ ...counter(), idle: "30d", lifetime: null });
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  await pass(30 * day - 1);
  // A real timer fires at once if it has to wait longer than this.
  expect(Math.max(...timers.mock.calls.map(([, wait = 0]) => wait))).toBeLessThan(2 ** 31);
  expect(bot.sent).toHaveLength(1);
  await pass(1);
  expect(bot.json()).toContain('"disabled":true');
});

test("checks the lifetime", () => {
  const wrong = JSON.parse('"a week"');
  expect(() => durable({ ...counter(), lifetime: wrong })).toThrow("Durations are positive");
});
