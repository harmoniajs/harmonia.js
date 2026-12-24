import { afterEach, describe, expect, jest, setSystemTime, test } from "bun:test";
import { ComponentType, RESTJSONErrorCodes } from "discord-api-types/v10";
import { z } from "zod";
import { milliseconds, type Duration } from "../src/duration.js";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { PageRequest, PagesDefinition, PagesResponse } from "../src/index.js";
import type { LoggerFactory } from "../src/logger.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot, type TestReply } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";
import { httpDiscord } from "./http-discord.js";

// The HTTP versions take the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

/** The same user for every bot, so they can still use what an earlier bot sent. */
const sam = { as: { id: "80351110224678912", username: "sam" } };
const letters = ["a", "b", "c", "d", "e"];

/** The buttons in a message. Brackets mark the ones that are greyed out. */
function buttons({ components }: TestReply) {
  const flatten = (component: any): any[] => component.components?.flatMap(flatten) ?? [component];
  return components
    .flatMap(flatten)
    .filter(({ type }) => type === ComponentType.Button)
    .map(({ label, emoji, disabled }) =>
      disabled ? `[${label ?? emoji.name}]` : (label ?? emoji.name),
    );
}

// Over HTTP, only a server that keeps running has timers. The Gateway ignores this.
const resident = { resident: true } as {};

/** Moves the clock, and lets what was waiting for it finish. */
async function later(time: Duration) {
  jest.advanceTimersByTime(milliseconds(time));
  for (let turn = 0; turn < 10; turn++) await new Promise(setImmediate);
}

afterEach(() => void jest.useRealTimers());
afterEach(() => void setSystemTime());

describe.each(runtimes)("over $runtime", (library) => {
  const { button, command, ephemeral, pages, testBot } = library;

  /** A bot with a `/list` command that shows pages. */
  function listBot(list: PagesDefinition, run: () => PagesResponse, config: any = {}) {
    const { state, logger, onError, ...settings } = config;
    const show = command({ name: "list", description: "Show a list", ...settings, run });
    return testBot({ modules: [{ commands: [show], components: [list] }], state, logger, onError });
  }

  /** Pages of the letters, two at a time. */
  function letterPages(settings: { lifetime?: "1h" } = {}) {
    return pages({
      id: "letters",
      size: 2,
      render: (items: string[]) => items.join(),
      ...settings,
    });
  }

  test("loads a page when someone gets to it", async () => {
    const requests: PageRequest[] = [];
    const results = pages({
      id: "results",
      state: z.object({ search: z.string().toUpperCase() }),
      load({ state, page, cursor }) {
        requests.push({ page, cursor });
        const next = { 1: "second", 2: "third", 3: null }[page];
        return { items: [`${state.search} ${page}`], next };
      },
      render: ([item], { state, page }) => `${item} (${state.search}, ${page})`,
    });
    const reply = await listBot(results, () => results({ search: "cats" })).command("list");
    expect(reply.content).toBe("CATS 1 (CATS, 1)");
    expect(buttons(reply)).toEqual(["[◀]", "[Page 1]", "▶"]);

    await reply.click("▶");
    expect(buttons(reply)).toEqual(["◀", "[Page 2]", "▶"]);
    await reply.click("▶");
    expect(reply.content).toBe("CATS 3 (CATS, 3)");
    expect(buttons(reply)).toEqual(["◀", "[Page 3]", "[▶]"]);
    await reply.click("◀");
    await reply.click("◀");
    expect(reply.content).toBe("CATS 1 (CATS, 1)");
    expect(requests).toEqual([
      { page: 1, cursor: undefined },
      { page: 2, cursor: "second" },
      { page: 3, cursor: "third" },
      { page: 2, cursor: "second" },
      { page: 1, cursor: undefined },
    ]);
  });

  test("works with APIs that only have page numbers", async () => {
    const cursors: unknown[] = [];
    const numbered = pages({
      id: "numbered",
      load({ page, cursor }) {
        cursors.push(cursor);
        return { items: [page], next: page < 2, pageCount: 2 };
      },
      render: ([page]) => `Number ${page}`,
    });
    const reply = await listBot(numbered, () => numbered()).command("list");
    expect(buttons(reply)).toEqual(["[◀]", "Page 1 of 2", "▶"]);
    await reply.click("▶");
    expect(reply.content).toBe("Number 2");
    expect(buttons(reply)).toEqual(["◀", "Page 2 of 2", "[▶]"]);
    expect(cursors).toEqual([undefined, undefined]);
  });

  test("splits a list into pages", async () => {
    const list = letterPages();
    const reply = await listBot(list, () => list(letters)).command("list");
    expect(reply.content).toBe("a,b");
    expect(buttons(reply)).toEqual(["[◀]", "Page 1 of 3", "▶"]);
    await reply.click("▶");
    await reply.click("▶");
    expect(reply.content).toBe("e");
    expect(buttons(reply)).toEqual(["◀", "Page 3 of 3", "[▶]"]);
  });

  test("jumps to a page", async () => {
    const list = pages({ id: "long", size: 1, render: ([item]: string[]) => `Letter ${item}` });
    const reply = await listBot(list, () => list(letters)).command("list");
    const form = await reply.click("Page 1 of 5");
    expect(form.modal).toMatchObject({
      title: "Go to a page",
      components: [{ label: "Page number", component: { placeholder: "1-5", max_length: 1 } }],
    });
    await form.submit({ page: "4" });
    expect(reply.content).toBe("Letter d");
    expect(buttons(reply)).toEqual(["◀", "Page 4 of 5", "▶"]);
    await reply.click("▶");
    expect(reply.content).toBe("Letter e");

    const jump = async (page: string) => {
      const form = await reply.click(/Page . of 5/.exec(buttons(reply).join())![0]);
      await form.submit({ page });
      return reply.content;
    };
    expect(await jump("2")).toBe("Letter b");
    expect(await jump("9")).toBe("Letter e");
    expect(await jump("x")).toBe("Letter e");
    expect((await reply.click("Page 5 of 5", sam)).content).toContain("belongs to someone else");
  });

  test("jumps to a page that has to be loaded, unless that takes a cursor", async () => {
    const loaded: number[] = [];
    const numbered = pages({
      id: "numbered",
      state: z.object({ search: z.string() }),
      load({ state, page }) {
        loaded.push(page);
        return { items: [`${state.search} ${page}`], next: page < 40, pageCount: 40 };
      },
      render: ([item]) => item!,
    });
    const reply = await listBot(numbered, () => numbered({ search: "cats" })).command("list");
    await (await reply.click("Page 1 of 40")).submit({ page: "38" });
    expect(reply.content).toBe("cats 38");
    expect(loaded).toEqual([1, 38]);

    const linked = pages({
      id: "linked",
      load: ({ page }) => ({ items: [page], next: page < 3 ? "more" : null, pageCount: 3 }),
      render: ([page]) => `Page ${page}`,
    });
    const list = await listBot(linked, () => linked()).command("list");
    for (const page of [1, 2, 3]) {
      expect(buttons(list)).toContain(`[Page ${page} of 3]`);
      if (page < 3) await list.click("▶");
    }
  });

  test("asks for a page in the app's words, from a button in the page's design", async () => {
    const list = pages({
      id: "styled",
      size: 1,
      render: ([item]: string[], { page, jump }) => ({
        content: item,
        components: [ui.row(jump({ label: `Seite ${page}`, style: "primary" }))],
      }),
    });
    const show = command({ name: "list", description: "Show a list", run: () => list(letters) });
    const jump = { title: "Zu einer Seite", label: "Seite" };
    for (const messages of [
      { jump },
      { jump: ({ interaction }: any) => interaction.locale && jump },
    ]) {
      const bot = testBot({ messages, modules: [{ commands: [show], components: [list] }] });
      const reply = await bot.command("list");
      expect(buttons(reply)).toEqual(["Seite 1"]);
      const form = await reply.click("Seite 1");
      expect(form.modal).toMatchObject({ title: jump.title, components: [{ label: jump.label }] });
      await form.submit({ page: "3" });
      expect(reply.content).toBe("c");
    }
  });

  test("greys out its buttons if nobody turns the page", async () => {
    const buy = button({ id: "buy", run: () => ephemeral("Bought") });
    const shop = pages({
      id: "shop",
      size: 2,
      idle: "5m",
      render: async (items: string[], { make }) => ({
        content: items.join(),
        components: [ui.row(await make(buy, { label: "Buy" }))],
      }),
    });
    const show = command({ name: "shop", description: "Show the shop", run: () => shop(letters) });
    const modules = [{ commands: [show], components: [shop, buy] }];
    const { logger, logged } = errorLog();
    const bot = testBot({ modules, logger, state: createMemoryStore(), ...resident });
    jest.useFakeTimers();
    const reply = await bot.command("shop");
    await later("4m");
    await reply.click("▶");
    await later("4m");
    expect(buttons(reply)).toEqual(["Buy", "◀", "Page 2 of 3", "▶"]);
    await later("1m");
    expect(buttons(reply)).toEqual(["Buy", "[◀]", "[Page 2 of 3]", "[▶]"]);
    expect(reply.content).toBe("c,d");
    expect((await reply.click("Buy")).content).toBe("Bought");
    expect(logged).toEqual([]);
  });

  test("leaves a message alone that another button replaced", async () => {
    const open = button({
      id: "open",
      update: true,
      run: () => ({ content: "Details", components: [] }),
    });
    const list = pages({
      id: "list",
      size: 1,
      idle: "5m",
      render: async ([item]: string[], { make }) => ({
        content: item,
        components: [ui.row(await make(open, { label: "Open" }))],
      }),
    });
    const show = command({ name: "list", description: "Show a list", run: () => list(letters) });
    const modules = [{ commands: [show], components: [list, open] }];
    const bot = testBot({ modules, state: createMemoryStore(), ...resident });
    jest.useFakeTimers();
    const reply = await bot.command("list");
    await reply.click("Open");
    await later("5m");
    expect(reply.content).toBe("Details");
    expect(reply.components).toEqual([]);
  });

  test("leaves its buttons on if the bot stops first", async () => {
    const list = pages({ id: "list", size: 1, idle: "5m", render: ([item]: string[]) => item! });
    const show = command({ name: "list", description: "Show a list", run: () => list(letters) });
    const { logger, logged } = errorLog();
    const modules = [{ commands: [show], components: [list] }];
    const bot = testBot({ modules, logger, state: createMemoryStore(), ...resident });
    jest.useFakeTimers();
    const reply = await bot.command("list");
    await later("4m");
    await bot.stop();
    await later("1m");
    expect(buttons(reply)).toEqual(["[◀]", "Page 1 of 5", "▶"]);
    expect(logged).toEqual([]);
  });

  test("can't be idle for longer than Discord allows", () => {
    const settings = { id: "list", render: () => "" };
    expect(() => pages({ ...settings, idle: "15m" })).not.toThrow();
    expect(() => pages({ ...settings, idle: "16m" })).toThrow("up to 15 minutes");
    expect(() => pages({ ...settings, idle: 0 })).toThrow("positive");
  });

  test("has no buttons if everything fits on one page", async () => {
    const list = pages({
      id: "short",
      render: (items: string[]) => items.join() || "Nothing found.",
    });
    const show = (items: string[]) => listBot(list, () => list(items)).command("list");
    const full = await show([...letters, ...letters]);
    expect(full.content).toBe("a,b,c,d,e,a,b,c,d,e");
    expect(full.components).toEqual([]);
    const empty = await show([]);
    expect(empty.content).toBe("Nothing found.");
    expect(empty.components).toEqual([]);
  });

  test("leaves the buttons to a page that places its own", async () => {
    const list = pages({
      id: "styled",
      size: 2,
      render: (items: string[], { page, pageCount, previous, next }) =>
        ui.message(
          ui.container(
            `Page ${page} of ${pageCount}: ${items}`,
            ui.row(previous({ emoji: "⬅️" }), next({ label: "More", style: "primary" })),
          ),
        ),
    });
    const reply = await listBot(list, () => list(letters)).command("list");
    expect(reply.content).toBe("Page 1 of 3: a,b");
    expect(buttons(reply)).toEqual(["[⬅️]", "More"]);
    await reply.click("More");
    await reply.click("More");
    expect(reply.content).toBe("Page 3 of 3: e");
    expect(buttons(reply)).toEqual(["⬅️", "[More]"]);
    await reply.click("⬅️");
    expect(reply.content).toBe("Page 2 of 3: c,d");
    expect(reply.components).toHaveLength(1);
  });

  test("adds its buttons below the page's own components", async () => {
    const buy = button({ id: "buy", state: z.string(), run: ({ state }) => `Bought ${state}.` });
    const shop = pages({
      id: "shop",
      size: 1,
      async render([item]: string[], { make }) {
        const row = ui.row(await make(buy, { label: "Buy", state: item! }));
        return { content: item, components: [row] };
      },
    });
    const show = command({ name: "shop", description: "Shop", run: () => shop(letters) });
    const bot = testBot({ modules: [{ commands: [show], components: [shop, buy] }] });
    const reply = await bot.command("shop");
    await reply.click("▶");
    expect(buttons(reply)).toEqual(["Buy", "◀", "Page 2 of 5", "▶"]);
    expect((await reply.click("Buy")).content).toBe("Bought b.");
  });

  test("lets everyone who can turn the page use its own buttons", async () => {
    const buy = button({ id: "buy", state: z.string(), run: ({ state }) => `Bought ${state}.` });
    const shop = pages({
      id: "shop",
      size: 1,
      async render([item]: string[], { make }) {
        const row = ui.row(await make(buy, { label: "Buy", state: item! }));
        return { content: item, components: [row] };
      },
    });
    const open = (name: string, shared: boolean) =>
      command({ name, description: "Shop", run: () => shop(letters, { shared }) });
    const commands = [open("market", true), open("locker", false)];
    const bot = testBot({ modules: [{ commands, components: [shop, buy] }] });

    const market = await bot.command("market");
    expect((await market.click("Buy", sam)).content).toBe("Bought a.");
    await market.click("▶", sam);
    expect((await market.click("Buy", sam)).content).toBe("Bought b.");
    expect((await market.click("Buy")).content).toBe("Bought b.");

    const locker = await bot.command("locker");
    await locker.click("▶");
    expect((await locker.click("Buy")).content).toBe("Bought b.");
    expect((await locker.click("Buy", sam)).content).toContain("belongs to someone else");
  });

  test("keeps nothing of the last page", async () => {
    const list = pages({
      id: "mixed",
      load: ({ page }) => ({ items: page === 1 ? letters : [], next: page === 1 }),
      render: (items) => (items.length ? { embeds: [{ title: items.join() }] } : "That's all."),
    });
    const reply = await listBot(list, () => list()).command("list");
    await reply.click("▶");
    expect(reply).toMatchObject({ content: "That's all.", embeds: [] });
    await reply.click("◀");
    expect(reply).toMatchObject({ content: "", embeds: [{ title: "a,b,c,d,e" }] });
  });

  test("only lets others turn the page if it's shared", async () => {
    const list = letterPages();
    const own = await listBot(list, () => list(letters)).command("list");
    expect(await own.click("▶", sam)).toMatchObject({
      content: "This interaction belongs to someone else.",
      ephemeral: true,
    });
    expect(own.content).toBe("a,b");

    const shared = await listBot(list, () => list(letters, { shared: true })).command("list");
    await shared.click("▶", sam);
    expect(shared.content).toBe("c,d");

    const everyone = pages({
      id: "everyone",
      load: ({ page }) => ({ items: [page], next: true }),
      render: ([page]) => `Page ${page}`,
    });
    const loaded = await listBot(everyone, () => everyone({ shared: true })).command("list");
    await loaded.click("▶", sam);
    expect(loaded.content).toBe("Page 2");
  });

  test("stays private if the command is", async () => {
    const list = letterPages();
    const bot = listBot(list, () => list(letters), { ephemeral: true });
    const reply = await bot.command("list");
    expect(reply.ephemeral).toBe(true);
    expect(await reply.click("▶")).toMatchObject({ content: "c,d", ephemeral: true });
    expect(reply.content).toBe("c,d");
  });

  test("replaces the message of a button that updates it", async () => {
    const list = letterPages();
    const open = button({ id: "open", update: true, run: () => list(["a"]) });
    const menu = command({
      name: "menu",
      description: "Show the menu",
      run: async ({ make }) => ({
        content: "Menu",
        components: [ui.row(await make(open, { label: "Open" }))],
      }),
    });
    const bot = testBot({ modules: [{ commands: [menu], components: [open, list] }] });
    const reply = await bot.command("menu");
    await reply.click("Open");
    expect(reply.content).toBe("a");
    expect(reply.components).toEqual([]);
  });

  test("works until its lifetime is over", async () => {
    setSystemTime(new Date("2026-01-01T12:00:00Z"));
    const list = letterPages({ lifetime: "1h" });
    const reply = await listBot(list, () => list(letters)).command("list");
    setSystemTime(new Date("2026-01-01T12:59:00Z"));
    await reply.click("▶");
    expect(reply.content).toBe("c,d");
    setSystemTime(new Date("2026-01-01T13:00:00Z"));
    expect((await reply.click("▶")).content).toBe("This interaction is no longer available.");
    expect(reply.content).toBe("c,d");
  });

  test("works after a restart, unless the saved data no longer fits", async () => {
    const state = createMemoryStore();
    const list = letterPages();
    const sent = await listBot(list, () => list(letters), { state }).command("list", {}, sam);

    /** Starts a new bot, and finds the message that the first one sent. */
    async function restart(list: PagesDefinition, logger?: LoggerFactory) {
      const run = () => ({ content: sent.content, components: [...sent.components] });
      const old = command({ name: "old", description: "Show the old message", run });
      const bot = testBot({ modules: [{ commands: [old], components: [list] }], state, logger });
      return bot.command("old");
    }

    const reply = await restart(letterPages());
    await reply.click("▶", sam);
    expect(reply.content).toBe("c,d");

    const { logged, logger } = errorLog();
    const load = () => ({ items: letters });
    const changed = await restart(pages({ id: "letters", load, render: String }), logger);
    expect((await changed.click("▶", sam)).content).toBe(
      "This interaction is no longer available.",
    );
    expect(logged[0]?.error.message).toBe("Component letters does not accept state");
  });

  test("runs onError when loading fails", async () => {
    let down = true;
    const flaky = pages({
      id: "flaky",
      load({ page }) {
        if (down) throw new Error("The API is down");
        return { items: [page], next: true };
      },
      render: ([page]) => `Page ${page}`,
    });
    const { logged, logger } = errorLog();
    const bot = listBot(flaky, () => flaky(), {
      logger,
      cooldown: "1h",
      onError: ({ error }: { error: Error }) => ephemeral(`Sorry! ${error.message}.`),
    });
    expect((await bot.command("list")).content).toBe("Sorry! The API is down.");

    // A failed command doesn't start its cooldown.
    down = false;
    const reply = await bot.command("list");
    down = true;
    expect(await reply.click("▶")).toMatchObject({
      content: "Sorry! The API is down.",
      ephemeral: true,
    });
    expect(reply.content).toBe("Page 1");
    down = false;
    await reply.click("▶");
    expect(reply.content).toBe("Page 2");
    expect(logged.map(({ handler }) => handler)).toEqual(["list", "flaky"]);
  });

  test("lets onError return pages", async () => {
    const list = letterPages();
    const bot = listBot(
      list,
      () => {
        throw new Error("No results");
      },
      { logger: errorLog().logger, onError: () => list(letters) },
    );
    const reply = await bot.command("list");
    await reply.click("▶");
    expect(reply.content).toBe("c,d");
  });

  test("explains what's wrong with a definition", async () => {
    expect(() => pages({ id: "none", size: 0, render: () => "" })).toThrow(
      "none needs a whole number of items per page, not 0",
    );

    const { logged, logger } = errorLog();
    const list = letterPages();
    const show = command({ name: "list", description: "Show a list", run: () => list(letters) });
    await testBot({ modules: [{ commands: [show] }], logger }).command("list");
    expect(logged[0]?.error.message).toBe("Register letters in `components` before using it");

    const long = pages({ id: "long", render: (items: string[]) => items.join() });
    await listBot(long, () => long(["a".repeat(2001)]), { logger }).command("list");
    expect(logged[1]?.error.message).toBe("A page of long is over 2,000 characters");
  });
});

describe("on a host that forgets everything after a request", () => {
  const list = http.pages({
    id: "list",
    size: 1,
    idle: "5m",
    render: ([item]: string[]) => item!,
  });
  const show = http.command({
    name: "list",
    description: "Show a list",
    ephemeral: true,
    run: () => list(letters),
  });
  const modules = [{ commands: [show], components: [list] }];

  test("greys out the buttons when `schedule` calls back", async () => {
    const scheduled: { id: string; deadline: number }[] = [];
    const bot = httpBot({
      modules,
      schedule: (id, deadline) => void scheduled.push({ id, deadline }),
    });
    setSystemTime(new Date("2026-01-01T12:00:00Z"));
    const reply = await bot.command("list");
    setSystemTime(new Date("2026-01-01T12:04:00Z"));
    await reply.click("▶");
    const [first, second] = scheduled;
    expect(second?.id).toBe(first!.id);
    expect(second?.deadline).toBe(Date.parse("2026-01-01T12:09:00Z"));

    setSystemTime(first!.deadline);
    await bot.app.views.wake({} as http.HttpEnv, first!.id);
    expect(buttons(reply)).toEqual(["◀", "Page 2 of 5", "▶"]);
    expect(scheduled[2]).toEqual(second!);

    setSystemTime(second!.deadline);
    await bot.app.views.wake({} as http.HttpEnv, first!.id);
    expect(buttons(reply)).toEqual(["[◀]", "[Page 2 of 5]", "[▶]"]);
    expect(reply.content).toBe("b");
    expect(reply.ephemeral).toBe(true);
  });

  test("only reports an error if the message still exists", async () => {
    const scheduled: { id: string; deadline: number }[] = [];
    const bot = httpDiscord({
      modules,
      state: createMemoryStore(),
      schedule: (id, deadline) => void scheduled.push({ id, deadline }),
    });
    await bot.command("list");
    const { id, deadline } = scheduled[0]!;
    setSystemTime(deadline);
    const wake = () => bot.app.views.wake({} as http.HttpEnv, id);
    Object.assign(bot.failure, { status: 404, code: RESTJSONErrorCodes.UnknownMessage });
    await wake();
    expect(bot.calls).toMatchObject([{ method: "GET", path: "/messages/@original" }]);
    Object.assign(bot.failure, { status: 401, code: RESTJSONErrorCodes.InvalidWebhookToken });
    await expect(wake()).rejects.toThrow("message lookup failed");
  });

  test("still shows the list without `schedule`", async () => {
    const { logger, logged } = errorLog();
    const bot = httpBot({ modules, logger, schedule: undefined });
    expect((await bot.command("list")).content).toBe("a");
    expect(logged[0]?.error.message).toContain("Set `schedule`");
  });
});
