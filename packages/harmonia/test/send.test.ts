import { describe, expect, test } from "bun:test";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { MessageTarget, SentMessage } from "../src/index.js";
import { testBot } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";

const state = z.object({ channelId: z.string(), messageId: z.string() });

interface Handler {
  defer?: boolean;
  ephemeral?: boolean;
  /** `close` schedules the task that edits a message. */
  run(context: any, close: (message: MessageTarget) => Promise<string>): Promise<any>;
}

/**
 * A bot with a `/poll` command and an "Again" button, which edits its message. The runtimes schedule
 * tasks differently, but the rest is the same.
 */
const runtimes = [
  {
    ...gateway,
    runtime: "Gateway",
    createBot({ run, ...handler }: Handler, reply: any = "Closed.") {
      const { logged, logger } = errorLog();
      const edits: boolean[] = [];
      const closePoll = gateway.task({
        id: "close-poll",
        state,
        run: async ({ edit, state }) => void edits.push(await edit(state, reply)),
      });
      const act = (context: object) =>
        run(context, (message) => closePoll.schedule({ in: "1h", state: message }));
      const again = gateway.button({ id: "again", update: true, run: act });
      const about = { name: "poll", description: "Start a poll" };
      const poll = gateway.command({ ...about, ...handler, run: act });
      const modules = [{ commands: [poll], components: [again], tasks: [closePoll] }];
      return { bot: testBot({ modules, logger }), again, edits, logged };
    },
  },
  {
    ...http,
    runtime: "HTTP",
    createBot({ run, ...handler }: Handler, reply: any = "Closed.") {
      const { logged, logger } = errorLog();
      const edits: boolean[] = [];
      const closePoll = http.task({
        id: "close-poll",
        state,
        run: async ({ edit, state }) => void edits.push(await edit(state, reply)),
      });
      const act = (context: http.HandlerContext) =>
        run(context, (message) => context.schedule(closePoll, { in: "1h", state: message }));
      const again = http.button({ id: "again", update: true, run: act });
      const about = { name: "poll", description: "Start a poll" };
      const poll = http.command({ ...about, ...handler, run: act });
      const modules = [{ commands: [poll], components: [again], tasks: [closePoll] }];
      return { bot: httpBot({ modules, logger }), again, edits, logged };
    },
  },
];

describe.each(runtimes)("over $runtime", ({ createBot, ephemeral }) => {
  test.each([false, true])("a task edits what `send()` sent (defer: %p)", async (defer) => {
    const { bot, edits, logged } = createBot({
      defer,
      async run({ send }, close) {
        const message = await send({ content: "Pizza?", embeds: [{ title: "Poll" }] });
        await close(message);
        return message;
      },
    });
    const poll = await bot.command("poll");
    expect(poll).toMatchObject({ content: "Pizza?", followUps: [] });

    await bot.runTasks();
    expect(poll).toMatchObject({ content: "Closed.", embeds: [{ title: "Poll" }] });
    expect(edits).toEqual([true]);
    expect(logged).toEqual([]);
  });

  test("an edit can switch the message to Components V2", async () => {
    const { bot } = createBot(
      {
        async run({ send }, close) {
          const message = await send({ content: "Pizza?", embeds: [{ title: "Poll" }] });
          await close(message);
          return message;
        },
      },
      ui.message(ui.text("Closed.")),
    );
    const poll = await bot.command("poll");
    await bot.runTasks();
    expect(poll).toMatchObject({ content: "Closed.", embeds: [] });
  });

  test("a button with `update: true` sends to the message that it's on", async () => {
    let clicks = 0;
    const { bot, again } = createBot({
      async run({ make, send }, close) {
        const buttons = ui.row(await make(again, { label: "Again" }));
        const message = await send({ content: `Round ${++clicks}`, components: [buttons] });
        if (clicks === 2) await close(message);
        return message;
      },
    });
    const poll = await bot.command("poll");
    expect((await poll.click("Again")).followUps).toEqual([]);
    expect(poll.content).toBe("Round 2");
    await bot.runTasks();
    expect(poll.content).toBe("Closed.");
  });

  test("every message has its own place", async () => {
    const { bot } = createBot({
      async run({ send }, close) {
        await send("Pizza?");
        const second: SentMessage = await send("Pasta?");
        await close(second);
        await send(ephemeral("Only you see this."));
        return "Vote now!";
      },
    });
    const poll = await bot.command("poll");
    await bot.runTasks();
    expect(poll.content).toBe("Pizza?");
    expect(poll.followUps).toMatchObject([
      { content: "Closed.", ephemeral: false },
      { content: "Only you see this.", ephemeral: true },
      { content: "Vote now!", ephemeral: false },
    ]);
  });

  test("says if there's no message to edit", async () => {
    const { bot, edits, logged } = createBot({
      ephemeral: true,
      async run({ send }, close) {
        const message = await send("Pizza?");
        await close(message);
        return message;
      },
    });
    const poll = await bot.command("poll");
    expect(poll.ephemeral).toBe(true);
    await bot.runTasks();
    expect(poll.content).toBe("Pizza?");
    expect(edits).toEqual([false]);
    expect(logged).toEqual([]);
  });

  test("a private `send()` replaces a public deferral", async () => {
    const { bot, edits } = createBot({
      defer: true,
      async run({ send }, close) {
        const message = await send(ephemeral("Pizza?"));
        await close(message);
        return message;
      },
    });
    const poll = await bot.command("poll");
    expect(poll).toMatchObject({ content: "Pizza?", ephemeral: true, followUps: [] });
    await bot.runTasks();
    expect(edits).toEqual([false]);
  });

  test("an error after `send()` doesn't replace what it sent", async () => {
    const { bot } = createBot({
      async run({ send }) {
        await send("Pizza?");
        throw new Error("Out of pizza");
      },
    });
    expect(await bot.command("poll")).toMatchObject({
      content: "Pizza?",
      followUps: [{ content: "Something went wrong.", ephemeral: true }],
    });
  });

  test("an edit that Discord can't take is an error", async () => {
    const unreadable = { content: "Closed.", files: [{ name: "votes.csv", attachment: 5 }] };
    const { bot, edits, logged } = createBot(
      {
        async run({ send }, close) {
          const message = await send("Pizza?");
          await close(message);
          return message;
        },
      },
      unreadable,
    );
    const poll = await bot.command("poll");
    await bot.runTasks();
    expect(poll.content).toBe("Pizza?");
    expect(edits).toEqual([]);
    expect(logged).toMatchObject([{ handler: "close-poll", error: expect.any(Error) }]);
  });
});

test("over HTTP, an edit needs the bot's token", async () => {
  const { logged, logger } = errorLog();
  const closePoll = http.task({
    id: "close-poll",
    run: ({ edit }) => edit({ channelId: "1", messageId: "2" }, "Closed."),
  });
  const poll = http.command({
    name: "poll",
    description: "Start a poll",
    run: async ({ schedule }) => schedule(closePoll, { in: "1h" }),
  });
  const bot = httpBot({ commands: [poll], tasks: [closePoll], token: undefined, logger });
  await bot.command("poll");
  await bot.runTasks();
  expect(logged).toMatchObject([
    {
      error: {
        message: "Set `token` in createHandler to send or edit messages without an interaction",
      },
    },
  ]);
});
