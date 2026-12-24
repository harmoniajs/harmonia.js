import { expect, test } from "bun:test";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { integration } from "../src/integration.js";
import { discord } from "./discord.js";
import { counter, slowCounter } from "./fixtures.js";

const initial = { count: 0, visible: true };

test("each request restores the view and only one of two simultaneous clicks wins", async () => {
  const definition = counter();
  await using bot = discord([definition], { resident: false });
  await bot.mount(definition(initial));
  await bot.restart();
  const first = bot.click();
  const second = bot.click();
  await Promise.all([first.dispatch(bot.peer()), second.dispatch(bot.peer())]);
  expect([...first.replies, ...second.replies]).toEqual(["This message changed. Try again."]);
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  expect(bot.errors).toEqual([]);

  await bot.click().dispatch(bot.peer());
  expect(bot.json()).toContain("**Counter:** 2 / 4");
});

test("a click or lookup never uses a copy that another process has changed", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await bot.click().dispatch(bot.peer());
  const click = bot.click();
  await click.dispatch();
  expect(click.replies).toEqual([]);
  expect(bot.json()).toContain("**Counter:** 2 / 4");

  await bot.click().dispatch(bot.peer());
  expect((await bot.get(definition, handle.id))?.state.count).toBe(3);
});

test("a process with an outdated copy reloads it after losing a write", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await bot.click().dispatch(bot.peer());
  await expect(handle.setState((draft) => draft.count++)).rejects.toThrow("changed elsewhere");
  const current = await bot.get(definition, handle.id);
  await current?.setState((draft) => draft.count++);
  expect(bot.json()).toContain("**Counter:** 2 / 4");
});

test("an ended view can't be brought back by a late click", async () => {
  const definition = counter();
  await using bot = discord([definition], { resident: false });
  const handle = await bot.mount(definition(initial));
  const late = bot.click();
  const peer = bot.peer();
  await peer.get(definition, handle.id);
  await handle.end();
  await late.dispatch(peer);
  expect(late.replies).toEqual(["This interaction is no longer available."]);
  expect(bot.json()).toContain('"disabled":true');
});

test("request-scoped views need an atomic store and can't be live", async () => {
  const state = { ...createMemoryStore(), compareAndSet: undefined };
  const edit = async () => {};
  expect(() =>
    integration.create({ state, views: [], resident: false, edit, report() {} }),
  ).toThrow("compareAndSet");
  await using bot = discord([], { resident: false });
  await expect(bot.mount(slowCounter(Promise.resolve()))).rejects.toThrow("resident: true");
});

test("a click that beats the reply's confirmation wins", async () => {
  const definition = counter();
  await using bot = discord([definition], { resident: false });
  const confirmed = Promise.withResolvers<void>();
  const mounting = bot.mount(definition(initial), false, () => confirmed.promise);
  await Bun.sleep(5);
  await bot.click().dispatch(bot.peer());
  confirmed.resolve();
  const handle = await mounting;
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  expect((await bot.peer().get(definition, handle.id))?.id).toBe(handle.id);
  expect(bot.errors).toEqual([]);
});

test("a view that changed elsewhere can still be ended after loading it again", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await bot.click().dispatch(bot.peer());
  await expect(handle.end()).rejects.toThrow("changed elsewhere");
  await (await bot.get(definition, handle.id))?.end();
  expect(bot.json()).toContain('"disabled":true');
});
