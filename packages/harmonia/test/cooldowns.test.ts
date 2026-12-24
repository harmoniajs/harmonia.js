import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { Cooldown, HarmoniaModule } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";

// The HTTP versions take the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

const start = new Date("2026-01-01T12:00:00Z");
const hours = (count: number) => new Date(start.getTime() + count * 3_600_000);
const ready = (date: Date) => `<t:${date.getTime() / 1000}:R>`;
const sam = { as: { username: "sam" } };

afterEach(() => void setSystemTime());

describe.each(runtimes)("over $runtime", (library) => {
  const { button, command, field, guard, messageCommand, modal } = library;
  const { allow, deny, ephemeral, userCommand, testBot } = library;

  /** A bot with a `/daily` command that gives coins. */
  function dailyBot(cooldown: Cooldown, { run = () => "Coins!", ...config }: any = {}) {
    setSystemTime(start);
    const { guards, state, logger, messages, onError } = config;
    const daily = command({ name: "daily", description: "Get coins", cooldown, guards, run });
    return testBot({ modules: [{ commands: [daily] }], state, logger, messages, onError });
  }

  test("makes only the user wait, and tells only them until when", async () => {
    const bot = dailyBot("24h");
    expect((await bot.command("daily")).content).toBe("Coins!");
    expect((await bot.command("daily", {}, sam)).content).toBe("Coins!");

    setSystemTime(hours(23));
    expect(await bot.command("daily")).toMatchObject({
      content: `You can use this again ${ready(hours(24))}.`,
      ephemeral: true,
    });
    setSystemTime(hours(24));
    expect((await bot.command("daily")).content).toBe("Coins!");
    expect((await bot.command("daily")).content).toContain(ready(hours(48)));
  });

  test("makes everyone in a server or channel wait", async () => {
    const news = { channel: { name: "news" } };

    const server = dailyBot({ time: 90_000, per: "guild" });
    expect((await server.command("daily")).content).toBe("Coins!");
    expect((await server.command("daily", {}, { ...sam, ...news })).content).toContain("again");
    expect((await server.command("daily", {}, { dm: true })).content).toBe("Coins!");
    expect((await server.command("daily", {}, { dm: true })).content).toContain("again");
    expect((await server.command("daily", {}, { ...sam, dm: true })).content).toBe("Coins!");

    const channel = dailyBot({ time: "1.5m", per: "channel" });
    expect((await channel.command("daily")).content).toBe("Coins!");
    expect((await channel.command("daily", {}, sam)).content).toContain("again");
    expect((await channel.command("daily", {}, news)).content).toBe("Coins!");
  });

  test("works on every kind of handler, each with its own cooldown", async () => {
    const about = { id: "poke", name: "poke", cooldown: "1h", run: () => "Poked." } as const;
    const poke = button({ ...about });
    const form = modal({
      ...about,
      id: "form",
      title: "Poke",
      fields: { who: field.text("Who").optional() },
    });
    const module: HarmoniaModule = {
      commands: [
        command({ ...about, description: "Poke" }),
        userCommand(about),
        messageCommand(about),
        command({
          name: "show",
          description: "Show the button",
          run: async ({ make }) => ({
            components: [ui.row(await make(poke, { label: "Poke" }))],
          }),
        }),
        command({ name: "form", description: "Show the form", run: ({ open }) => open(form) }),
      ],
      components: [poke, form],
    };
    const bot = testBot({ modules: [module] });
    const ways = [
      () => bot.command("poke"),
      () => bot.userCommand("poke"),
      () => bot.messageCommand("poke"),
      async () => (await bot.command("show")).click("Poke"),
      async () => (await bot.command("form")).submit(),
    ];
    for (const use of ways) {
      expect((await use()).content).toBe("Poked.");
      expect((await use()).content).toContain("You can use this again");
    }
  });

  test("says what the handler wants, or else what the app wants", async () => {
    const messages = { cooldown: "Slow down!" };
    const app = dailyBot("24h", { messages });
    await app.command("daily");
    expect(await app.command("daily")).toMatchObject({ content: "Slow down!", ephemeral: true });

    let received: any;
    const bot = dailyBot(
      {
        time: "24h",
        async reply(context) {
          received = context;
          return { embeds: [{ description: `Your next coins are ready ${context.ready}.` }] };
        },
      },
      { messages },
    );
    await bot.command("daily");
    expect(await bot.command("daily")).toMatchObject({
      embeds: [{ description: `Your next coins are ready ${ready(hours(24))}.` }],
      ephemeral: true,
    });
    expect(received).toMatchObject({ readyAt: hours(24), interaction: { locale: "en-US" } });
  });

  test("doesn't count a use that fails or that a guard stops", async () => {
    const { logger, logged } = errorLog();
    let open = false;
    let broken = true;
    const bot = dailyBot("24h", {
      logger,
      guards: [guard(() => (open ? allow() : deny(ephemeral("We're closed."))))],
      onError: ({ error }: { error: Error }) => error.message,
      run() {
        if (broken) throw new Error("No coins left");
        return "Coins!";
      },
    });
    expect((await bot.command("daily")).content).toBe("We're closed.");
    open = true;
    expect((await bot.command("daily")).content).toBe("No coins left");
    broken = false;
    expect((await bot.command("daily")).content).toBe("Coins!");
    expect((await bot.command("daily")).content).toContain("You can use this again");
    expect(logged).toHaveLength(1);
  });

  test("a slow use that fails doesn't reset a newer one", async () => {
    const { logger } = errorLog();
    const running = Promise.withResolvers<void>();
    const slow = Promise.withResolvers<string>();
    const answers = [slow.promise, "Coins!"];
    const bot = dailyBot("1h", {
      logger,
      run() {
        running.resolve();
        return answers.shift();
      },
    });
    const first = bot.command("daily");
    await running.promise;

    setSystemTime(hours(1));
    expect((await bot.command("daily")).content).toBe("Coins!");
    slow.reject(new Error("Too slow"));
    expect((await first).content).toBe("Something went wrong.");
    expect((await bot.command("daily")).content).toContain("You can use this again");
  });

  test("only lets one of two uses in the same instant through", async () => {
    let coins = 0;
    const bot = dailyBot("24h", { run: () => `${++coins} coins!` });
    const replies = await Promise.all([bot.command("daily"), bot.command("daily")]);
    expect(replies.map((reply) => reply.content).sort()).toEqual([
      "1 coins!",
      `You can use this again ${ready(hours(24))}.`,
    ]);
  });

  test("leaves a button and its message alone while someone waits", async () => {
    const vote = button({
      id: "vote",
      cooldown: "1h",
      consume: "once",
      update: true,
      run: () => ({ content: "Voted.", components: [] }),
    });
    const poll = command({
      name: "poll",
      description: "Start a poll",
      async run({ make }) {
        return { content: "Vote!", components: [ui.row(await make(vote, { label: "Yes" }))] };
      },
    });
    setSystemTime(start);
    const bot = testBot({ modules: [{ commands: [poll], components: [vote] }] });
    await (await bot.command("poll")).click("Yes");

    const second = await bot.command("poll");
    expect(await second.click("Yes")).toMatchObject({
      content: `You can use this again ${ready(hours(1))}.`,
      ephemeral: true,
    });
    expect(second.content).toBe("Vote!");
    setSystemTime(hours(1));
    await second.click("Yes");
    expect(second.content).toBe("Voted.");
  });

  test("doesn't count a click that came too late", async () => {
    const both = Promise.withResolvers<void>();
    let clicks = 0;
    const claim = button({
      id: "claim",
      cooldown: "1h",
      consume: "once",
      guards: [
        guard(async () => {
          if (++clicks === 2) both.resolve();
          await both.promise;
          return allow();
        }),
      ],
      run: () => "It's yours!",
    });
    const drop = command({
      name: "drop",
      description: "Drop a gift",
      async run({ make }) {
        // Only HTTP has a type for `shared` here.
        const options: object = { label: "Claim", shared: true };
        return { components: [ui.row(await make(claim, options))] };
      },
    });
    const bot = testBot({ modules: [{ commands: [drop], components: [claim] }] });
    const gift = await bot.command("drop");
    const replies = await Promise.all([gift.click("Claim"), gift.click("Claim", sam)]);
    const late = "This interaction is no longer available.";
    const contents = replies.map((reply) => reply.content);
    expect(contents.toSorted()).toEqual(["It's yours!", late]);

    const loser = contents[0] === late ? {} : sam;
    expect((await (await bot.command("drop")).click("Claim", loser)).content).toBe("It's yours!");
  });

  test("works with a store that can't compare", async () => {
    const { compareAndSet: _, ...state } = createMemoryStore();
    let broken = true;
    const { logger } = errorLog();
    const bot = dailyBot("24h", {
      state,
      logger,
      run() {
        if (broken) throw new Error("No coins left");
        return "Coins!";
      },
    });
    await bot.command("daily");
    broken = false;
    expect((await bot.command("daily")).content).toBe("Coins!");
    expect((await bot.command("daily")).content).toContain("You can use this again");
  });

  test("still reports the error if the store fails too", async () => {
    const { logger, logged } = errorLog();
    const state = createMemoryStore();
    const bot = dailyBot("24h", {
      logger,
      state,
      run() {
        state.compareAndSet = async () => {
          throw new Error("The store is down");
        };
        throw new Error("No coins left");
      },
    });
    expect((await bot.command("daily")).content).toBe("Something went wrong.");
    expect(logged.map(({ error }) => (error as Error).message)).toEqual([
      "No coins left",
      "The store is down",
    ]);
  });
});

test("an HTTP app with a cooldown needs a store", () => {
  const about = { description: "Get coins" };
  const daily = http.command({ ...about, name: "daily", cooldown: "24h", run: () => "Coins!" });
  const group = http.command.group({ ...about, name: "get", commands: [daily] });
  const coins = http.command({ ...about, name: "coins", groups: [group] });

  const create = (command: http.HttpCommand) => () =>
    http.createHandler({ publicKey: "", modules: [{ commands: [command] }] });
  expect(create(daily)).toThrow("Set `state` in createHandler");
  expect(create(coins)).toThrow("Set `state` in createHandler");
});
