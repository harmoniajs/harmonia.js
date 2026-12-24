import { expect, spyOn, test } from "bun:test";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { integration } from "../src/integration.js";
import { discord } from "./discord.js";
import { counter, poll, slowCounter } from "./fixtures.js";

const initial = { count: 0, visible: true };
const nobody = { votes: {}, closed: false };

type Bot = ReturnType<typeof discord>;

/** Clicks from 20 people who all see the same message. */
function crowd(bot: Bot) {
  return Array.from({ length: 20 }, (_, index) => {
    const click = bot.click(bot.id(index % 2));
    click.event.userId = `user-${index}`;
    return click;
  });
}

test("everyone's click on a control with an ID counts", async () => {
  await using bot = discord([poll]);
  await bot.mount(poll(nobody, { shared: true }));
  const clicks = crowd(bot);
  await Promise.all(clicks.map((click) => click.dispatch()));
  expect(clicks.flatMap(({ replies }) => replies)).toEqual([]);
  expect(bot.json()).toContain("yes: 10");
  expect(bot.json()).toContain("no: 10");
});

test("a control with an ID keeps its custom ID, as Discord refuses one that's gone", async () => {
  await using bot = discord([poll]);
  await bot.mount(poll(nobody, { shared: true }));
  const before = [bot.id(0), bot.id(1), bot.id(2)];
  await bot.click().dispatch();
  expect(bot.json()).toContain("yes: 1");
  expect([bot.id(0), bot.id(1), bot.id(2)]).toEqual(before);

  await bot.restart();
  await bot.click(before[1]).dispatch();
  expect(bot.json()).toContain("no: 1");
  expect([bot.id(0), bot.id(1), bot.id(2)]).toEqual(before);
});

test("a control without an ID gets a new custom ID when the message changes", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  const before = bot.id();
  await bot.click().dispatch();
  expect(bot.id()).not.toBe(before);
});

test("everyone's click counts when each one is a request of its own", async () => {
  await using bot = discord([poll], { resident: false });
  await bot.mount(poll(nobody, { shared: true }));
  const clicks = crowd(bot);
  await Promise.all(clicks.map((click) => click.dispatch(bot.peer())));
  expect(clicks.flatMap(({ replies }) => replies)).toEqual([]);
  expect(bot.json()).toContain("yes: 10");
  expect(bot.json()).toContain("no: 10");
  expect(bot.errors).toEqual([]);
});

/** Clicks over HTTP, where nothing says when an update arrives. */
function overHttp(click: ReturnType<Bot["click"]>, arrival?: Promise<void>) {
  const { event } = click;
  const { update } = event;
  event.edit = update;
  event.update = async (message) => {
    if (arrival) void arrival.then(() => update(message));
    else await update(message);
  };
  return click;
}

test("over HTTP, the newest state shows even if an older update arrives last", async () => {
  await using bot = discord([poll], { resident: false });
  await bot.mount(poll(nobody, { shared: true }));
  const arrival = Promise.withResolvers<void>();
  const slow = overHttp(bot.click(bot.id(0)), arrival.promise);
  const fast = overHttp(bot.click(bot.id(1)));
  fast.event.userId = "another";
  await slow.dispatch(bot.peer());
  const settled = fast.dispatch(bot.peer());
  await Bun.sleep(5);
  arrival.resolve();
  await Bun.sleep(5);
  expect(bot.json()).toContain("no: 0");

  await settled;
  expect(bot.json()).toContain("yes: 1");
  expect(bot.json()).toContain("no: 1");
  expect(bot.sent).toHaveLength(4);
  expect(bot.errors).toEqual([]);
});

test("over HTTP, a view that ended stays ended if an older update arrives last", async () => {
  await using bot = discord([poll], { resident: false });
  await bot.mount(poll(nobody, { shared: true }));
  const arrival = Promise.withResolvers<void>();
  const slow = overHttp(bot.click(bot.id(0)), arrival.promise);
  const end = overHttp(bot.click(bot.id(2)));
  await slow.dispatch(bot.peer());
  const settled = end.dispatch(bot.peer());
  await Bun.sleep(5);
  arrival.resolve();
  await settled;
  expect(bot.json()).toContain("Votes: 1");
});

test("over HTTP, only the last of many clicks shows the message again", async () => {
  await using bot = discord([poll], { resident: false });
  await bot.mount(poll(nobody, { shared: true }));
  const clicks = crowd(bot).map((click) => overHttp(click));
  await Promise.all(clicks.map((click) => click.dispatch(bot.peer())));
  expect(bot.sent).toHaveLength(1 + 20 + 1);
  expect(bot.json()).toContain("yes: 10");
});

test("over HTTP, a click shows the message once if nobody else just clicked", async () => {
  await using bot = discord([poll], { resident: false });
  await bot.mount(poll(nobody, { shared: true }));
  await overHttp(bot.click(bot.id(0))).dispatch(bot.peer());
  expect(bot.sent).toHaveLength(2);

  using now = spyOn(Date, "now");
  now.mockReturnValue(Date.now() + 3000);
  await overHttp(bot.click(bot.id(1))).dispatch(bot.peer());
  expect(bot.sent).toHaveLength(3);
});

test("a click on a control with an ID is refused once the control is disabled", async () => {
  await using bot = discord([poll]);
  const handle = await bot.mount(poll(nobody));
  const late = bot.click();
  await handle.setState((draft) => {
    draft.closed = true;
  });
  await late.dispatch();
  expect(late.replies).toEqual(["This message changed. Try again."]);
  expect(handle.state.votes).toEqual({});
});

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
  await expect(handle.setState((draft) => draft.count++)).rejects.toThrow("out of date");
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
  await expect(handle.end()).rejects.toThrow("out of date");
  await (await bot.get(definition, handle.id))?.end();
  expect(bot.json()).toContain('"disabled":true');
});
