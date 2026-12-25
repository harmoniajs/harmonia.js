import { describe, expect, test } from "bun:test";
import { ChannelType } from "discord.js";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { SentMessage } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot, type TestBotConfig } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";
import { httpDiscord } from "./http-discord.js";

const start = { name: "start", description: "Schedule the task" };
const work = { id: "work", state: z.object({ channel: z.string(), join: z.any() }) };

/** Schedules a task from a command with a "Join" button, and runs it. The runtimes do the same. */
const runtimes = [
  {
    runtime: "Gateway",
    async runTask(run: (context: any) => Promise<unknown>, config: Partial<TestBotConfig> = {}) {
      const { logged, logger } = errorLog();
      const task = gateway.task({ ...work, run });
      const join = gateway.button({ id: "join", run: () => "Welcome!" });
      const command = gateway.command({
        ...start,
        async run({ interaction }) {
          const button = await join.make({ shared: true, label: "Join" });
          const state = { channel: interaction.channelId, join: button };
          return task.schedule({ in: "1h", state });
        },
      });
      const modules = [{ commands: [command], components: [join], tasks: [task] }];
      const bot = testBot({ logger, ...config, modules });
      await bot.command("start");
      await bot.runTasks();
      return { bot, logged };
    },
  },
  {
    runtime: "HTTP",
    async runTask(run: (context: any) => Promise<unknown>) {
      const { logged, logger } = errorLog();
      const task = http.task({ ...work, run });
      const join = http.button({ id: "join", run: () => "Welcome!" });
      const command = http.command({
        ...start,
        async run({ interaction, make, schedule }) {
          const button = await make(join, { shared: true, label: "Join" });
          const state = { channel: interaction.channel.id, join: button };
          return schedule(task, { in: "1h", state });
        },
      });
      const bot = httpBot({ commands: [command], components: [join], tasks: [task], logger });
      await bot.command("start");
      await bot.runTasks();
      return { bot, logged };
    },
  },
];

describe.each(runtimes)("a task over $runtime", ({ runTask }) => {
  test("sends a message and edits it", async () => {
    let news: SentMessage | undefined;
    const { bot, logged } = await runTask(async ({ send, edit, state }) => {
      news = await send(state.channel, "We're live!");
      await send(state.channel, "Come and join!");
      // Like after saving it as another task's state.
      expect(await edit(JSON.parse(JSON.stringify(news)), "That's it for today.")).toBe(true);
    });
    expect(logged).toEqual([]);
    expect(news).toMatchObject({ channelId: expect.any(String), messageId: expect.any(String) });
    expect(bot.messages).toMatchObject([
      { content: "That's it for today." },
      { content: "Come and join!" },
    ]);
  });

  test("sends components that people can click", async () => {
    const { bot } = await runTask(({ send, state }) =>
      send(state.channel, ui.message("Movie night!", ui.row(state.join))),
    );
    const [invite] = bot.messages;
    expect(invite?.content).toBe("Movie night!");
    const reply = await invite!.click("Join", { as: { username: "sam" } });
    expect(reply.content).toBe("Welcome!");
  });

  test("continues long text in more messages", async () => {
    const { bot } = await runTask(async ({ send, edit, state }) => {
      const embeds = [{ title: "Report" }];
      const report = await send(state.channel, { content: "a".repeat(4500), embeds });
      await edit(report, "Too long, sorry.");
    });
    expect(bot.messages.map(({ content, embeds }) => [content, embeds.length])).toEqual([
      ["Too long, sorry.", 1],
      ["a".repeat(2000), 0],
      ["a".repeat(500), 0],
    ]);
  });
});

const [{ runTask }] = runtimes as [(typeof runtimes)[0]];

test("on Discord.js, nobody is pinged by default", async () => {
  const bodies: any[] = [];
  await runTask(
    async ({ send, state }) => {
      await send(state.channel, `<@7> ${"a".repeat(2000)}`);
      const allowedMentions = { users: ["7"] };
      await send(state.channel, { content: `<@7> ${"a".repeat(2000)}`, allowedMentions });
    },
    { onRequest: ({ body }) => void bodies.push(body) },
  );
  expect(bodies.map(({ allowed_mentions }) => allowed_mentions)).toMatchObject([
    { parse: [] },
    { parse: [] },
    { users: ["7"] },
    { users: ["7"] },
  ]);
});

test("on Discord.js, it works for a server on another shard", async () => {
  const elsewhere = { id: "77", guild_id: "88", name: "far-away", type: ChannelType.GuildText };
  const { bot, logged } = await runTask(
    async ({ client, send, edit }) => {
      expect(await client.channels.fetch("77")).toBeNull();
      const news = await send("77", "We're live!");
      expect(await edit(news, "That's it for today.")).toBe(true);
      // Bots don't expect channels without a server there.
      expect(client.channels.cache.has("77")).toBe(false);
    },
    { onRequest: ({ method }) => (method === "GET" ? elsewhere : undefined) },
  );
  expect(logged).toEqual([]);
  expect(bot.messages).toMatchObject([{ content: "That's it for today." }]);
});

test("on Discord.js, a channel without messages is an error", async () => {
  const category = { id: "77", guild_id: "88", name: "Chat", type: ChannelType.GuildCategory };
  const { logged } = await runTask(({ send }) => send("77", "Hi!"), { onRequest: () => category });
  expect(logged).toMatchObject([
    { handler: "work", error: { message: "Channel 77 can't have messages" } },
  ]);
});

/** Runs a task over HTTP, to look at its requests. */
async function wake(run: (context: http.TaskContext<undefined>) => Promise<unknown>) {
  let due = "";
  const task = http.task({ id: "work", run });
  const command = http.command({
    ...start,
    run: ({ schedule }) => schedule(task, { in: "1h" }),
  });
  const discord = httpDiscord({
    commands: [command],
    tasks: [task],
    token: "secret",
    state: createMemoryStore(),
    schedule: (id) => void (due = id),
  });
  await discord.command("start");
  const { app, calls, failure, logged } = discord;
  return { calls, failure, logged, running: app.wake({} as http.HttpEnv, due) };
}

test("over HTTP, nobody is pinged by default", async () => {
  const file = { name: "report.txt", attachment: new Blob(["All good"]) };
  const { calls, running } = await wake(async ({ send }) => {
    await send("7", { content: `<@7> ${"a".repeat(2000)}`, files: [file] });
    await send("7", { content: "<@7>", allowed_mentions: { users: ["7"] } });
  });
  await running;
  const request = { method: "POST", path: "/channels/7/messages", authorization: "Bot secret" };
  expect(calls).toMatchObject([
    { ...request, files: ["report.txt"], body: { allowed_mentions: { parse: [] } } },
    { ...request, files: [], body: { allowed_mentions: { parse: [] } } },
    { ...request, files: [], body: { allowed_mentions: { users: ["7"] } } },
  ]);
});

test("over HTTP, trying again can't send a message twice", async () => {
  const { calls, failure, running } = await wake(async ({ send }) => {
    failure.status = 503;
    setTimeout(() => (failure.status = 200), 50);
    await send("7", "a".repeat(2001));
  });
  await running;
  const [failed, again, rest] = calls.map(({ body }) => body);
  expect(failed).toMatchObject({ nonce: expect.any(String), enforce_nonce: true });
  expect(failed.nonce.length).toBeLessThanOrEqual(25);
  expect(again).toEqual(failed);
  expect(rest.nonce).not.toBe(failed.nonce);
});

test("over HTTP, a message that Discord refuses is an error", async () => {
  const { failure, logged, running } = await wake(async ({ send }) => {
    failure.status = 403;
    await send("7", "Hi!");
  });
  await running;
  expect(logged).toMatchObject([
    {
      handler: "work",
      error: { message: expect.stringMatching(/^Discord message failed \(403\)/) },
    },
  ]);
});
