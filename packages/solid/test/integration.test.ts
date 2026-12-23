import { expect, test } from "bun:test";
import { command } from "harmonia.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { gatewayDiscord } from "../../harmonia/test/gateway-discord.js";
import { storeKey } from "../src/record.js";
import { counter, slowCounter } from "./fixtures.js";

test("a live view answers a command, and clicks on it edit the message", async () => {
  const live = command({
    name: "live",
    description: "Live counter",
    run: () => slowCounter(Promise.resolve()),
  });
  const bot = await gatewayDiscord({ modules: [{ commands: [live] }] });

  const [sent, ...others] = await bot.command("live");
  expect(others).toEqual([]);
  const control = JSON.stringify(sent).match(/solid:[a-f0-9]{32}:\d+:\d+/)?.[0];
  const clicked = await bot.click(control!, { on: "50" });
  expect(clicked).toMatchObject([{ path: "/callback", body: { type: 7 } }]);
  expect(JSON.stringify(clicked)).toContain("Wait 1");
});

test("a handler can mount a durable view, save its ID and return it", async () => {
  const definition = counter();
  const state = createMemoryStore();
  const mounted = Promise.withResolvers<string>();
  const count = command({
    name: "count",
    description: "Counter",
    async run({ mount }) {
      const view = await mount(definition({ count: 3, visible: true }));
      mounted.resolve(view.id);
      return view;
    },
  });
  const bot = await gatewayDiscord({
    state,
    modules: [{ commands: [count], views: [definition] }],
  });

  await bot.command("count");
  const id = await mounted.promise;
  await new Promise(setImmediate);
  expect(bot.calls).toHaveLength(1);
  expect(JSON.stringify(bot.calls)).toContain("**Counter:** 3 / 6");
  expect(bot.logged).toEqual([]);

  const saved = JSON.parse((await state.get(storeKey(id)))!);
  expect(saved.expiresAt).toBeGreaterThan(Date.now() + 23 * 3_600_000);

  const view = await bot.app.views.get(definition, id);
  expect(view?.state.count).toBe(3);
  await view?.setState((draft) => {
    draft.count = 4;
  });
  expect(view?.state.count).toBe(4);
});
