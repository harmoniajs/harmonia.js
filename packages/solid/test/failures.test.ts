import { expect, test } from "bun:test";
import { onCleanup } from "solid-js";
import { durable, view } from "../src/index.js";
import { storeKey } from "../src/record.js";
import { discord } from "./discord.js";
import { background, counter, expiring, finishable, slowCounter } from "./fixtures.js";

const initial = { count: 0, visible: true };
const messages = (errors: unknown[]) => errors.map((error) => (error as Error).message);

test("a view that was sent keeps working if saving its message fails", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial), false, () => {
    bot.failure.store = true;
  });
  expect(messages(bot.errors)).toEqual(["Store unavailable"]);

  bot.failure.store = false;
  await handle.setState((draft) => draft.count++);
  await bot.restart();
  await (await bot.get(definition, handle.id))?.setState((draft) => draft.count++);
  expect(bot.json()).toContain("**Counter:** 2 / 4");
});

test.each([
  { answer: "Discord refused it", error: { code: 50007 }, saved: false },
  { answer: "its answer got lost", error: { code: "ECONNRESET" }, saved: true },
])("a message that failed stays saved if $answer: $saved", async ({ error, saved }) => {
  const definition = counter();
  await using bot = discord([definition]);
  const failed = Object.assign(new Error("Not sent"), error);
  const mounting = bot.mount(definition(initial), false, () => Promise.reject(failed));
  await expect(mounting).rejects.toBe(failed);
  const [, id] = bot.id().split(":");
  expect((await bot.store.get(storeKey(id!))) !== null).toBe(saved);
});

test("a view works without its alarm", async () => {
  const definition = durable({ ...counter(), idle: "10m" });
  await using bot = discord([definition], { resident: false });
  bot.failure.schedule = true;
  const handle = await bot.mount(definition(initial));
  const click = bot.click();
  await click.dispatch();
  expect(click.replies).toEqual([]);
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  expect(messages(bot.errors)).toEqual(["Alarm unavailable", "Alarm unavailable"]);

  // The host tries again if waking the view fails.
  await expect(bot.wake(handle.id)).rejects.toThrow("Alarm unavailable");
});

test("a click ends an idle view whose last edit failed", async () => {
  const definition = expiring(() => {});
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  bot.failure.edit = true;
  await Bun.sleep(80);
  expect(messages(bot.errors)).toEqual(["Discord unavailable"]);

  await bot.restart();
  bot.failure.edit = false;
  const click = bot.click();
  await click.dispatch();
  expect(bot.json()).toContain("Expired");
  expect(click.replies).toEqual([]);
});

test("waking an idle view again retries its last edit", async () => {
  const definition = expiring(() => {});
  await using bot = discord([definition], { resident: false });
  const handle = await bot.mount(definition(initial));
  await bot.restart();
  await Bun.sleep(60);
  bot.failure.edit = true;
  await expect(bot.wake(handle.id)).rejects.toThrow("Discord unavailable");
  bot.failure.edit = false;
  await bot.wake(handle.id);
  expect(bot.json()).toContain("Expired");
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("a handler that ended its view never runs twice", async () => {
  const definition = finishable(() => {});
  await using bot = discord([definition]);
  await bot.mount(definition({ count: 1 }));
  bot.failure.edit = true;
  await bot.click().dispatch();
  bot.failure.edit = false;
  await bot.click().dispatch();
  expect(bot.json()).toContain('"disabled":true');
  expect(bot.json()).not.toContain("Done: 3");
});

test("a view can be ended again if the store failed", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  bot.failure.store = true;
  await expect(handle.end()).rejects.toThrow("Store unavailable");
  bot.failure.store = false;
  await handle.end();
  expect(bot.json()).toContain('"disabled":true');
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("a view ends when its message is deleted", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  bot.failure.deleted = true;
  await expect(handle.setState((draft) => draft.count++)).rejects.toThrow("Unknown Message");
  expect(await bot.get(definition, handle.id)).toBeUndefined();
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("deleting a message isn't an error", async () => {
  let cleaned = 0;
  let update = (_value: number[]) => {};
  const definition = expiring(() => cleaned++);
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  const live = background(
    (write) => (update = write),
    () => cleaned++,
  );
  await bot.mount(live);
  bot.failure.deleted = true;
  update([1]);
  await Bun.sleep(80);
  expect(cleaned).toBe(2);
  expect(bot.errors).toEqual([]);
});

test("an idle view that's in use in another process isn't an error", async () => {
  const definition = expiring(() => {});
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  const peer = bot.peer([durable({ ...definition, idle: "10m" })]);
  await bot.click().dispatch(peer);
  await Bun.sleep(80);
  expect(bot.errors).toEqual([]);
  expect(await bot.store.get(storeKey(handle.id))).not.toBeNull();
  await peer.detach();
});

test("an error in onCleanup doesn't stop the view from ending", async () => {
  await using bot = discord();
  const handle = await bot.mount(
    view(() => {
      onCleanup(() => {
        throw new Error("Cleanup failed");
      });
      return "Hello";
    }),
  );
  await handle.end(() => "Goodbye");
  expect(bot.json()).toContain("Goodbye");
  expect(messages(bot.errors)).toEqual(["Cleanup failed"]);
});

test("detaching waits for every view, even if one fails to open", async () => {
  await using bot = discord();
  const lost = Promise.withResolvers<void>();
  const working = Promise.withResolvers<void>();
  const failing = bot.mount(slowCounter(working.promise), false, () => lost.promise);
  await bot.mount(slowCounter(working.promise));
  const click = bot.click().dispatch();
  await Bun.sleep(0);
  let detached = false;
  const detaching = bot.restart().then(() => (detached = true));
  lost.reject(new Error("Connection lost"));
  await expect(failing).rejects.toThrow("Connection lost");
  await Bun.sleep(5);
  expect(detached).toBe(false);
  working.resolve();
  await Promise.all([click, detaching]);
  expect(bot.json()).toContain("Wait 1");
});

test("a click that's still waiting when the bot stops isn't an error", async () => {
  await using bot = discord();
  const working = Promise.withResolvers<void>();
  await bot.mount(slowCounter(working.promise));
  const running = bot.click().dispatch();
  await Bun.sleep(0);
  const waiting = bot.click();
  const waited = waiting.dispatch();
  await Bun.sleep(0);
  const detaching = bot.restart();
  working.resolve();
  await Promise.all([running, waited, detaching]);
  expect(waiting.replies).toEqual(["changed"]);
  expect(bot.errors).toEqual([]);
});

test("a click that never finishes doesn't keep other views open", async () => {
  let cleaned = 0;
  const bot = discord();
  await bot.mount(
    background(
      () => {},
      () => cleaned++,
    ),
  );
  await bot.mount(slowCounter(new Promise(() => {})));
  void bot.click().dispatch();
  await Bun.sleep(0);
  void bot.restart();
  await Bun.sleep(0);
  expect(cleaned).toBe(1);
});
