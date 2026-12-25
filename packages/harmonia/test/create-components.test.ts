import { describe, expect, test } from "bun:test";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot, type TestReply } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";
import { gatewayDiscord, replied, repliedPrivately } from "./gateway-discord.js";

type Vote = gateway.ButtonDefinition;

const start = { name: "start", description: "Start it" };
const sam = { username: "sam" };
const alex = { username: "alex" };
const state = { order: "7" };
const thanks = "Thanks for rating order 7!";
const notYours = "This interaction belongs to someone else.";

// The HTTP versions do the same with the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

describe.each(runtimes)("over $runtime", (runtime) => {
  const { button, command, deny, ephemeral, guard, modal, stringSelect, task, testBot } = runtime;

  const rate = button({
    id: "rate",
    state: z.object({ order: z.string() }),
    run: ({ state }) => `Thanks for rating order ${state.order}!`,
  });
  const row = ui.row(rate({ label: "Rate us", state }));

  const click = async (message: TestReply, as: object) =>
    (await message.click("Rate us", { as: as as typeof sam })).content;

  /** Runs a command as Sam, in an app with the button. */
  async function reply(
    run: (context: gateway.HandlerContext<ChatInputCommandInteraction>) => any,
    settings: { defer?: boolean; ephemeral?: boolean } = {},
  ) {
    const { logged, logger } = errorLog();
    const modules = [{ commands: [command({ ...start, ...settings, run })], components: [rate] }];
    const bot = testBot({ modules, logger });
    const message = await bot.command("start", {}, { as: sam });
    return { bot, message, logged };
  }

  test.each<[string, () => any, object]>([
    ["a row", () => ({ components: [row] }), {}],
    ["a box", () => ui.message(ui.container("How was it?", row)), {}],
    ["a section", () => ui.message(ui.section("Rate it", rate({ label: "Rate us", state }))), {}],
    ["a private reply", () => ephemeral({ components: [row] }), {}],
    ["a slow reply", () => ({ components: [row] }), { defer: true }],
  ])("in %s, only the person who gets it can click", async (_, run, settings) => {
    const { message } = await reply(run, settings);
    expect(await click(message, alex)).toBe(notYours);
    expect(await click(message, sam)).toBe(thanks);
  });

  test("`send()` works like a reply", async () => {
    const { message } = await reply(({ send }) => send({ components: [row] }));
    expect(await click(message, alex)).toBe(notYours);
    expect(await click(message, sam)).toBe(thanks);
  });

  test("a reply can say who else can click", async () => {
    const { message } = await reply(() => ({
      components: [ui.row(rate({ label: "Rate us", state, shared: true }))],
    }));
    expect(await click(message, alex)).toBe(thanks);
  });

  test("the same button can go to several people", async () => {
    const { bot, message } = await reply(() => ({ components: [row] }));
    const second = await bot.command("start", {}, { as: alex });
    expect(await click(message, sam)).toBe(thanks);
    expect(await click(second, alex)).toBe(thanks);
    expect(await click(second, sam)).toBe(notYours);
  });

  test("a button can be changed before it's sent", async () => {
    const { message } = await reply(() => {
      const button = { ...rate({ label: "Rate us", state }), disabled: true };
      return { components: [ui.row(button, rate({ label: "Now", state }))] };
    });
    expect(message.components).toMatchObject([
      { components: [{ label: "Rate us", disabled: true }, { label: "Now" }] },
    ]);
    expect((await message.click("Now", { as: sam })).content).toBe(thanks);
  });

  test("in a message from `bot`, everyone can click unless it says who", async () => {
    const ask = task({
      id: "ask",
      state: z.string(),
      async run({ bot, state: ownerId }) {
        await bot.send("7", { components: [row] });
        await bot.send("7", { components: [ui.row(rate({ label: "Rate us", state, ownerId }))] });
        await bot.edit(await bot.send("7", "How was it?"), { components: [row] });
      },
    });
    const samId = "1234";
    const run = () => ask.schedule({ in: "1h", state: samId });
    const modules = [{ commands: [command({ ...start, run })], components: [rate], tasks: [ask] }];
    const bot = testBot({ modules });
    await bot.command("start");
    await bot.runTasks();
    const [everyone, one, edited] = bot.messages;
    expect(await click(everyone!, alex)).toBe(thanks);
    expect(await click(edited!, alex)).toBe(thanks);
    expect(await click(one!, alex)).toBe(notYours);
    expect(await click(one!, { ...sam, id: samId })).toBe(thanks);
  });

  test("`api` saves them too", async () => {
    const posts: any[] = [];
    const post = command({
      ...start,
      async run({ api }) {
        await api.channels.createMessage("7", { components: [row] });
        await api.channels.createForumThread("8", {
          name: "Pizza",
          message: { components: [row] },
        });
        return "Done.";
      },
    });
    const bot = testBot({
      modules: [{ commands: [post], components: [rate] }],
      onRequest({ path, body }) {
        if (path === "/channels/8/threads") posts.push(body);
        return path === "/channels/8/threads" ? { id: "9" } : undefined;
      },
    });
    await bot.command("start");
    expect(await click(bot.messages[0]!, alex)).toBe(thanks);
    const id = expect.stringMatching(/^h:[a-f0-9]{32}$/);
    expect(posts).toMatchObject([
      { message: { components: [{ components: [{ custom_id: id }] }] } },
    ]);
  });

  test("a select menu and a modal work the same way", async () => {
    const form = modal({
      id: "form",
      title: "Your order",
      state: z.string(),
      fields: {},
      run: ({ state }) => `Ordered ${state}.`,
    });
    const pick = stringSelect({
      id: "pick",
      value: z.string(),
      run: ({ values: [food = ""] }) => form({ state: food }),
    });
    const options = [{ label: "Pizza", value: "pizza" }];
    const menu = command({
      ...start,
      run: () => ({ components: [ui.row(pick({ placeholder: "Food", options }))] }),
    });
    const bot = testBot({ modules: [{ commands: [menu], components: [pick, form] }] });
    const message = await bot.command("start");
    const opened = await message.select("Food", "pizza");
    expect((await opened.submit()).content).toBe("Ordered pizza.");
  });

  test("a guard and the app's messages can use them", async () => {
    const members = guard(() => deny({ components: [row] }));
    const gone = button({ id: "gone", consume: "once", run: () => "Gone" });
    const join = command({ ...start, guards: [members], run: () => "Welcome!" });
    const once = command({
      name: "once",
      description: "Once",
      run: () => ({ components: [ui.row(gone({ label: "Once" }))] }),
    });
    const bot = testBot({
      modules: [{ commands: [join, once], components: [rate, gone] }],
      messages: { expired: { components: [row] } },
    });
    expect(await click(await bot.command("start", {}, { as: sam }), sam)).toBe(thanks);
    const message = await bot.command("once", {}, { as: sam });
    await message.click("Once", { as: sam });
    expect(await click(await message.click("Once", { as: sam }), sam)).toBe(thanks);
  });

  test("a mistake reaches the handler's `onError`", async () => {
    const other = button({ id: "other", run: () => "Hi!" });
    const wrong = { label: "Rate us", state: { order: 7 } } as any;
    for (const [component, message] of [
      [other({ label: "Hi" }), "Register other in `components` before using it"],
      [rate({ label: "Rate us" } as any), "Component rate is missing state"],
      [rate(wrong), "order: "],
    ] as const) {
      const failing = command({
        ...start,
        run: () => ({ components: [ui.row(component)] }),
        onError: ({ error }) => error.message,
      });
      const { logger } = errorLog();
      const bot = testBot({ modules: [{ commands: [failing], components: [rate] }], logger });
      expect((await bot.command("start")).content).toContain(message);
    }
  });
});

describe("on Discord.js", () => {
  /** A bot with a `/start` command that can use a button. */
  const voteBot = (run: (vote: Vote, interaction: ChatInputCommandInteraction) => any) => {
    const vote = gateway.button({ id: "vote", run: () => "Voted" });
    const command = gateway.command({ ...start, run: ({ interaction }) => run(vote, interaction) });
    return gatewayDiscord({ modules: [{ commands: [command], components: [vote] }] });
  };

  /** Finds the ID of the only button in a message. */
  const idOf = ({ custom_id, components }: any): string => custom_id ?? idOf(components[0]);

  test.each([
    ["a row", (row: ActionRowBuilder<any>) => row],
    ["a box", (row: ActionRowBuilder<any>) => new ContainerBuilder().addActionRowComponents(row)],
  ])("a builder can hold one in %s", async (_, wrap) => {
    const bot = await voteBot((vote) => {
      const row = new ActionRowBuilder<any>().addComponents(vote({ label: "Vote" }));
      return { components: [wrap(row)] };
    });
    const [reply] = await bot.command("start");
    const id = idOf(reply!.body.data);
    expect(await bot.click(id)).toMatchObject([replied("Voted")]);
    expect(await bot.click(id, { user: "5" })).toMatchObject([repliedPrivately(notYours)]);
  });

  test("a builder can be next to one", async () => {
    const docs = new ButtonBuilder({ style: ButtonStyle.Link, label: "Docs", url: "https://a.b" });
    const bot = await voteBot((vote) =>
      ui.message(ui.row(vote({ label: "Vote" })), ui.section("Read this first.", docs as any)),
    );
    const [reply] = await bot.command("start");
    const [, section] = reply!.body.data.components;
    expect(section.accessory).toEqual(docs.toJSON());
  });

  test("Discord.js can send one that says who can use it", async () => {
    const bot = await voteBot((vote, interaction) =>
      interaction.reply({ components: [ui.row(vote({ label: "Vote", shared: true }))] }),
    );
    const [reply] = await bot.command("start");
    expect(await bot.click(idOf(reply!.body.data))).toMatchObject([replied("Voted")]);
  });

  test("Discord.js can't send one that doesn't", async () => {
    const bot = await voteBot((vote, interaction) =>
      interaction.reply({ components: [ui.row(vote({ label: "Vote" }))] }),
    );
    await bot.command("start");
    expect(bot.logged[0]?.error.message).toBe(
      "Say who can use vote with `ownerId` or `shared: true` to send it yourself",
    );
  });

  test("Discord.js can open a modal", async () => {
    const form = gateway.modal({ id: "form", title: "Form", fields: {}, run: () => "Sent" });
    const open = gateway.button({
      id: "open",
      run: async ({ interaction }) => void (await interaction.showModal(form())),
    });
    const bot = await gatewayDiscord({ modules: [{ components: [open, form] }] });
    const { custom_id } = await bot.sent(open({ label: "Open" }));
    const [opened] = await bot.click(custom_id);
    expect(await bot.submit(opened!.body.data.custom_id, {})).toMatchObject([replied("Sent")]);
  });

  test("one that isn't registered can't be sent", () => {
    const other = gateway.button({ id: "other", run: () => "Hi!" });
    expect(() => JSON.stringify(other({ label: "Hi", shared: true }))).toThrow(
      "Register other in a module's `components` before using it",
    );
  });
});

test("over HTTP, only Harmonia can send one", () => {
  const vote = http.button({ id: "vote", run: () => "Voted" });
  expect(() => JSON.stringify(vote({ label: "Vote", shared: true }))).toThrow(
    "Return vote() from a handler, or send it with `bot` or `api`",
  );
});

test("a saved button has nothing but its ID, state and owner", async () => {
  const store = createMemoryStore();
  const saved: unknown[] = [];
  const state: gateway.StateStore = {
    ...store,
    async set(key, value, lifetime) {
      saved.push(key, JSON.parse(value), lifetime);
      await store.set(key, value, lifetime);
    },
  };
  const count = gateway.button({
    id: "count",
    state: z.object({ count: z.string().transform(Number) }),
    lifetime: "5m",
    run: ({ state }) => `${state.count + 1}`,
  });
  const bot = await gatewayDiscord({ state, modules: [{ components: [count] }] });
  const { custom_id } = await bot.sent(
    count({ label: "Count", state: { count: "3" }, ownerId: "2" }),
  );

  expect(custom_id).toMatch(/^h:[a-f0-9]{32}$/);
  expect(saved).toEqual([
    `harmonia:component:${custom_id.slice(2)}`,
    { definitionId: "count", ownerId: "2", shared: false, state: { count: "3" } },
    300_000,
  ]);
  expect(await bot.click(custom_id)).toMatchObject([replied("4")]);
});

test("a task can only be scheduled while something runs", async () => {
  const remind = http.task({ id: "remind", run() {} });
  await expect(remind.schedule({ in: "1h" })).rejects.toThrow(
    "Schedule or cancel remind in a handler or another task",
  );
});
