import { expect, test } from "bun:test";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { button, command, type HttpConfig, type SlashContext } from "harmonia.js/http";
import type { ViewMessage } from "harmonia.js/integrations";
import { row } from "harmonia.js/ui";
import { httpDiscord } from "../../harmonia/test/http-discord.js";
import { durable, type ViewHandle } from "../src/index.js";
import { storeKey } from "../src/record.js";
import { counter, expiring, media, poll, slowCounter } from "./fixtures.js";

const initial = { count: 0, visible: true };

function controls(data: ViewMessage): string[] {
  return JSON.stringify(data).match(/solid:[a-f0-9]{32}:[^"]+/g) ?? [];
}

function setup(run: (context: SlashContext) => any, config: Partial<HttpConfig>) {
  const store = createMemoryStore();
  const bot = httpDiscord({
    state: store,
    commands: [command({ name: "open", description: "Open", run })],
    ...config,
  });
  return { store, bot };
}

test("a durable view answers clicks from handlers that never saw it", async () => {
  const definition = counter();
  const { bot, store } = setup(() => definition(initial), { views: [definition] });
  const opened = await bot.command("open");
  expect(opened).toMatchObject({ type: 4, data: { flags: 32768 } });
  expect(bot.calls).toMatchObject([{ method: "POST", path: "/interactions/123/token/callback" }]);
  const [increment] = controls(opened.data);

  const first = await bot.click(increment!);
  expect(first).toMatchObject({ type: 7, data: { content: null, embeds: [] } });
  expect(JSON.stringify(first.data)).toContain("**Counter:** 1 / 2");
  const stranger = await bot.click(controls(first.data)[0]!, { user: "stranger" });
  expect(stranger.data).toMatchObject({ content: expect.stringContaining("someone else") });

  const stale = await bot.click(increment!);
  expect(stale.type).toBe(7);
  expect(controls(stale.data)).toEqual(controls(first.data));
  expect(bot.calls.at(-1)).toMatchObject({
    method: "POST",
    body: { content: "This message changed. Try again.", flags: 64 },
  });
  const saved = JSON.parse((await store.get(storeKey(increment!.split(":")[1]!)))!);
  expect(saved.state.count).toBe(1);
  expect(JSON.stringify(saved)).not.toContain("token");
  expect(bot.logged).toEqual([]);
});

test("a vote on an older message counts, and then shows the newest votes again", async () => {
  const { bot } = setup(() => poll({ votes: {}, closed: false }, { shared: true }), {
    views: [poll],
  });
  const opened = await bot.command("open");
  const [yes = "", no = ""] = controls(opened.data);
  await bot.click(yes);
  expect(bot.calls).toHaveLength(1);

  const late = await bot.click(no, { user: "another" });
  expect(late.type).toBe(7);
  expect(bot.calls).toHaveLength(2);
  expect(bot.calls[1]).toMatchObject({ method: "PATCH", path: "/messages/@original" });
  for (const message of [late.data, bot.calls[1]?.body]) {
    expect(JSON.stringify(message)).toContain("yes: 1");
    expect(JSON.stringify(message)).toContain("no: 1");
  }
  expect(bot.logged).toEqual([]);
});

test("updates and expires views from other code with the bot token", async () => {
  const definition = expiring(() => {});
  let id = "";
  const scheduled: string[] = [];
  const { bot, store } = setup(
    async ({ mount }) => {
      const handle: ViewHandle = await mount(definition(initial));
      id = handle.id;
      return handle;
    },
    { views: [definition], token: () => "secret", schedule: (id) => void scheduled.push(id) },
  );
  await bot.command("open");
  expect(bot.calls).toMatchObject([{ method: "POST", path: "/interactions/123/token/callback" }]);
  expect(scheduled).toEqual([id]);
  const { views } = bot.app;
  const updated = await views.with({}, definition, id, (view) =>
    view.setState((draft) => {
      draft.count = 9;
    }),
  );
  expect(updated).toBe(true);
  expect(bot.calls.at(-1)).toMatchObject({
    method: "PATCH",
    path: "/channels/channel/messages/message",
    authorization: "Bot secret",
  });
  expect(JSON.stringify(bot.calls.at(-1)?.body)).toContain("**Counter:** 9 / 18");

  await Bun.sleep(60);
  await bot.app.wake({}, id);
  expect(JSON.stringify(bot.calls.at(-1)?.body)).toContain("Expired");
  expect(await store.get(storeKey(id))).toBeNull();
  expect(await views.with({}, definition, id, () => {})).toBe(false);
  await expect(views.with({}, counter(), id, () => {})).rejects.toThrow("Register counter");
});

test("a view ends once its message is deleted", async () => {
  const active = counter();
  const idle = expiring(() => {});
  const ids: string[] = [];
  const { bot, store } = setup(
    async ({ mount }) => {
      const definition = ids.length ? idle : active;
      const handle: ViewHandle = await mount(definition(initial));
      ids.push(handle.id);
      return handle;
    },
    { views: [active, idle], token: "secret" },
  );
  await bot.command("open");
  await bot.command("open");
  const [activeId = "", idleId = ""] = ids;
  Object.assign(bot.failure, { status: 404, code: 10008 });

  const { views } = bot.app;
  const change = () =>
    views.with({}, active, activeId, (view) => view.setState((draft) => void draft.count++));
  await expect(change()).rejects.toThrow("/messages/message failed (404)");
  expect(await change()).toBe(false);

  await Bun.sleep(60);
  await bot.app.wake({}, idleId);
  expect(await store.get(storeKey(idleId))).toBeNull();
  expect(bot.logged).toEqual([]);
});

test("live views need a resident handler, which keeps them between requests", async () => {
  const run = () => slowCounter(Promise.resolve());
  const serverless = setup(run, {});
  await serverless.bot.command("open");
  expect(serverless.bot.logged[0]?.error.message).toContain("resident: true");

  const { bot } = setup(run, { resident: true });
  const opened = await bot.command("open", bot.app);
  let [id] = controls(opened.data);
  for (const count of [1, 2]) {
    const { data } = await bot.click(id!, {}, bot.app);
    expect(JSON.stringify(data)).toContain(`Wait ${count}`);
    [id] = controls(data);
  }
  await bot.app.detach();
  expect((await bot.click(id!)).data.content).toContain("no longer available");
});

test("a slow control is deferred, then edited", async () => {
  const { bot } = setup(() => slowCounter(Bun.sleep(2100)), { resident: true });
  const opened = await bot.command("open", bot.app);
  const answer = await bot.click(controls(opened.data)[0]!, {}, bot.app);
  expect(answer.type).toBe(6);
  expect(bot.calls.at(-1)).toMatchObject({ method: "PATCH", path: "/messages/@original" });
  expect(JSON.stringify(bot.calls.at(-1)?.body)).toContain("Wait 1");
  await bot.app.detach();
});

test("uploads a view's files, and keeps a private view private", async () => {
  const report = durable({ ...counter(), id: "report", render: media });
  const { bot } = setup(() => {}, {
    views: [report],
    commands: [
      command({ name: "open", description: "Open", ephemeral: true, run: () => report(initial) }),
    ],
  });
  expect(await bot.command("open")).toEqual({ type: 5, data: { flags: 64 } });
  expect(bot.calls).toMatchObject([{ method: "PATCH", files: ["report.txt"] }]);
  expect(bot.calls[0]?.body.allowed_mentions).toEqual({ parse: [] });
});

test("replies with an error when the first save fails", async () => {
  const definition = counter();
  const { bot } = setup(() => definition(initial), {
    views: [definition],
    state: {
      ...createMemoryStore(),
      compareAndSet: async () => {
        throw new Error("Store unavailable");
      },
    },
  });
  const { type, data } = await bot.command("open");
  expect({ type, content: data.content }).toEqual({
    type: 4,
    content: "Something went wrong.",
  });
  expect(bot.logged).toMatchObject([{ error: { message: "Store unavailable" } }]);
});

test("a view that Discord rejects is an error", async () => {
  const definition = counter();
  const { bot } = setup(() => definition(initial), { views: [definition] });
  bot.failure.status = 400;
  expect(await bot.command("open")).toMatchObject({
    type: 4,
    data: { content: "Something went wrong.", flags: 64 },
  });
  expect(bot.logged).toMatchObject([
    { error: { message: "Discord reply failed (400)" }, interactionId: "123" },
  ]);
});

test("a view works even if Discord's answer to it is lost", async () => {
  const definition = counter();
  const { bot } = setup(() => definition(initial), { views: [definition] });
  bot.failure.status = 400;
  await bot.command("open");
  const { data } = await bot.click(controls(bot.calls[0]?.body.data)[0]!);
  expect(JSON.stringify(data)).toContain("**Counter:** 1 / 2");
});

test("a view can replace the message of the control that opened it", async () => {
  const definition = counter();
  const start = button({ id: "start", update: true, run: () => definition(initial) });
  const { bot } = setup(
    async ({ make }) => ({ components: [row(await make(start, { label: "Start" }))] }),
    { views: [definition], components: [start] },
  );
  const { data } = await bot.command("open");
  const replaced = await bot.click(data.components[0].components[0].custom_id);
  expect(replaced).toMatchObject({ type: 7, data: { content: null, embeds: [] } });
  expect(bot.calls).toEqual([]);
  const next = await bot.click(controls(replaced.data)[0]!);
  expect(JSON.stringify(next.data)).toContain("**Counter:** 1 / 2");
});
