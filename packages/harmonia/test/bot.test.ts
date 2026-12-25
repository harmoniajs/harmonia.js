import { describe, expect, test } from "bun:test";
import { ChannelType, EmbedBuilder } from "discord.js";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { BotContext, MessageTarget } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot, type TestBotConfig, type TestRequest } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";

// The HTTP versions do the same with the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

const start = { name: "start", description: "Start it" };

describe.each(runtimes)("over $runtime", ({ button, command, testBot, userCommand }) => {
  /** Uses `bot` in a command, and returns the requests that aren't about the reply. */
  async function use<Result>(
    run: (context: BotContext) => Promise<Result>,
    { onRequest, ...config }: Partial<TestBotConfig> = {},
  ) {
    const { logged, logger } = errorLog();
    const requests: TestRequest[] = [];
    let result: Result | undefined;
    const handler = command({
      ...start,
      async run(context) {
        result = await run(context);
        return "Done.";
      },
    });
    const bot = testBot({
      logger,
      ...config,
      modules: [{ commands: [handler] }],
      onRequest(request) {
        requests.push(request);
        return onRequest?.(request);
      },
    });
    await bot.command("start");
    return { bot, logged, requests, result };
  }

  test("sends a message, edits it and deletes it", async () => {
    const { bot, logged } = await use(async ({ bot }) => {
      const news = await bot.send("7", "We're live!");
      const typo = await bot.send("7", "Come and jion!");
      // Like after saving it as a task's state.
      const saved: MessageTarget = JSON.parse(JSON.stringify(news));
      expect(await bot.edit(saved, "That's it for today.")).toBe(true);
      expect(await bot.delete(typo)).toBe(true);
      expect(await bot.delete(typo)).toBe(false);
      expect(await bot.edit(typo, "Come and join!")).toBe(false);
    });
    expect(logged).toEqual([]);
    expect(bot.messages).toMatchObject([{ content: "That's it for today." }]);
  });

  test("sends components that people can click", async () => {
    const join = button({ id: "join", run: () => "Welcome!" });
    const invite = command({
      ...start,
      async run({ bot, make }: any) {
        const button = await make(join, { shared: true, label: "Join" });
        await bot.send("7", ui.message("Movie night!", ui.row(button)));
        return "Done.";
      },
    });
    const bot = testBot({ modules: [{ commands: [invite], components: [join] }] });
    await bot.command("start");
    const [message] = bot.messages;
    expect(message?.content).toBe("Movie night!");
    const reply = await message!.click("Join", { as: { username: "sam" } });
    expect(reply.content).toBe("Welcome!");
  });

  test("continues long text in more messages", async () => {
    const { bot } = await use(async ({ bot }) => {
      const embeds = [{ title: "Report" }];
      const report = await bot.send("7", { content: "a".repeat(4500), embeds });
      await bot.edit(report, "Too long, sorry.");
    });
    expect(bot.messages.map(({ content, embeds }) => [content, embeds.length])).toEqual([
      ["Too long, sorry.", 1],
      ["a".repeat(2000), 0],
      ["a".repeat(500), 0],
    ]);
  });

  test("an edit can switch a message to Components V2", async () => {
    const { bot } = await use(async ({ bot }) => {
      const poll = await bot.send("7", { content: "Pizza?", embeds: [{ title: "Poll" }] });
      await bot.edit(poll, ui.message("Voting is closed."));
    });
    expect(bot.messages).toMatchObject([{ content: "Voting is closed.", embeds: [] }]);
  });

  test("can't send the same message twice by trying again", async () => {
    const { requests } = await use(async ({ bot }) => {
      await bot.send("7", "a".repeat(2001));
    });
    const [first, rest] = requests.map(({ body }) => body);
    expect(first).toMatchObject({ nonce: expect.any(String), enforce_nonce: true });
    expect(first.nonce.length).toBeLessThanOrEqual(25);
    expect(rest).toMatchObject({ nonce: expect.any(String), enforce_nonce: true });
    expect(rest.nonce).not.toBe(first.nonce);
  });

  test("sends direct messages to those who accept them", async () => {
    const reach = userCommand({
      name: "Reach",
      async run({ bot, target }) {
        const message = await bot.dm(target.id, "Your order is on its way.");
        return message ? "Sent." : "Their DMs are closed.";
      },
    });
    const bot = testBot({ modules: [{ commands: [reach] }] });
    const closed = await bot.userCommand("Reach", { username: "sam", dms: false });
    expect(closed.content).toBe("Their DMs are closed.");
    expect(bot.messages).toEqual([]);

    const open = await bot.userCommand("Reach", { username: "sam", dms: true });
    expect(open.content).toBe("Sent.");
    expect(bot.messages).toMatchObject([{ content: "Your order is on its way." }]);
  });

  test("a direct message that fails for another reason is an error", async () => {
    const { logged } = await use(({ bot }) => bot.dm("7", "Hi!"), {
      onRequest({ path }) {
        if (path.endsWith("/messages"))
          throw Object.assign(new Error("Rate limited"), { code: 40003 });
      },
    });
    expect(logged).toMatchObject([{ error: { message: expect.stringContaining("Rate limited") } }]);
  });

  test("starts a thread in any kind of channel", async () => {
    const kinds = {
      1: ChannelType.GuildText,
      2: ChannelType.GuildAnnouncement,
      3: ChannelType.GuildForum,
      4: ChannelType.GuildMedia,
    };
    const { bot, logged, requests } = await use(
      async ({ bot }) => {
        for (const id of Object.keys(kinds))
          await bot.thread(id, { name: "Movies", message: `${id}${"a".repeat(2000)}` });
      },
      {
        onRequest({ method, path }) {
          const id = path.split("/").at(-1);
          return method === "GET" ? { id, type: Object(kinds)[id!] } : undefined;
        },
      },
    );
    expect(logged).toEqual([]);
    const started = requests.filter(({ path }) => path.endsWith("/threads"));
    const post = { content: `3${"a".repeat(1999)}`, allowed_mentions: { parse: [] } };
    expect(started.map(({ body }) => body)).toMatchObject([
      { name: "Movies", type: ChannelType.PublicThread },
      { name: "Movies", type: ChannelType.AnnouncementThread },
      { name: "Movies", message: post },
      { name: "Movies", message: { content: expect.stringMatching(/^4a+$/) } },
    ]);
    expect(bot.messages.map(({ content }) => content.length)).toEqual([
      2000, 1, 2000, 1, 2000, 1, 2000, 1,
    ]);
  });

  test("starts a private thread without looking at the channel", async () => {
    const { bot, requests } = await use(async ({ bot }) => {
      const ticket = await bot.thread("7", { name: "Ticket 12", private: true });
      await bot.send(ticket, "Someone will be right with you.");
    });
    expect(requests).toMatchObject([
      { path: "/channels/7/threads", body: { name: "Ticket 12", type: ChannelType.PrivateThread } },
      { path: expect.stringMatching(/^\/channels\/\d+\/messages$/) },
    ]);
    expect(bot.messages).toMatchObject([{ content: "Someone will be right with you." }]);
  });

  test("starts a thread under a message", async () => {
    const { logged, requests, result } = await use(async ({ bot }) => {
      const poll = await bot.send("7", "Pizza?");
      const thread = await bot.thread(poll, "Discussion");
      return { poll, thread };
    });
    expect(logged).toEqual([]);
    const { poll, thread } = result!;
    expect(thread).toBe(poll.messageId);
    expect(requests[1]).toEqual({
      method: "POST",
      path: `/channels/7/messages/${poll.messageId}/threads`,
      body: { name: "Discussion" },
    });
  });

  test("takes messages from Discord.js and `api`", async () => {
    const { requests } = await use(async ({ bot }) => {
      await bot.thread({ id: "8", channelId: "7" }, "From Discord.js");
      await bot.thread({ id: "8", channel_id: "7" }, "From `api`");
      await bot.delete({ id: "8", channel_id: "7" });
    });
    expect(requests.map(({ path }) => path)).toEqual([
      "/channels/7/messages/8/threads",
      "/channels/7/messages/8/threads",
      "/channels/7/messages/8",
    ]);
  });

  test.each<[error: string, (bot: any) => Promise<unknown>]>([
    [`"general" isn't a channel ID`, (bot) => bot.send("general", "Hi!")],
    [`undefined isn't a channel ID`, (bot) => bot.send(undefined, "Hi!")],
    [`<@7> isn't a user ID`, (bot) => bot.dm({ id: "7", toString: () => "<@7>" }, "Hi!")],
    [`"Hi!" isn't a user ID`, (bot) => bot.dm("Hi!", "7")],
    [`undefined isn't a message ID`, (bot) => bot.edit({ channelId: "7" }, "Hi!")],
    [`undefined isn't a channel ID`, (bot) => bot.delete({ messageId: "7" })],
    [`"" isn't a channel ID`, (bot) => bot.thread("", "Movies")],
    [
      "A thread under a message can't be private",
      (bot) => bot.thread({ channelId: "7", messageId: "8" }, { name: "Movies", private: true }),
    ],
  ])("says %p before it sends anything", async (message, run) => {
    const { logged, requests } = await use(({ bot }) => run(bot));
    expect(logged).toMatchObject([{ error: { message } }]);
    expect(requests).toEqual([]);
  });

  test("says what a post in a forum needs", async () => {
    const { logged } = await use(({ bot }) => bot.thread("7", "Movies"), {
      onRequest: () => ({ id: "7", type: ChannelType.GuildForum }),
    });
    expect(logged).toMatchObject([{ error: { message: "A post in a forum needs a `message`" } }]);
  });
});

test("on Discord.js, it sends whatever Discord.js can", async () => {
  const requests: TestRequest[] = [];
  const news = gateway.command({
    ...start,
    async run({ bot }) {
      await bot.send("7", {
        content: "Look!",
        embeds: [new EmbedBuilder({ title: "News" })],
        files: [{ name: "news.txt", attachment: Buffer.from("All good") }],
        reply: { messageReference: "8" },
        nonce: "mine",
      });
      await bot.send("7", {
        content: "<@9>",
        allowedMentions: { users: ["9"], repliedUser: true },
      });
      await bot.edit({ channelId: "7", messageId: "8" }, { content: null, attachments: [] });
      return "Done.";
    },
  });
  const bot = testBot({
    modules: [{ commands: [news] }],
    onRequest: (request) => void requests.push(request),
  });
  await bot.command("start");
  expect(requests).toMatchObject([
    {
      body: {
        content: "Look!",
        embeds: [{ title: "News" }],
        message_reference: { message_id: "8" },
        allowed_mentions: { parse: [] },
        nonce: "mine",
        enforce_nonce: false,
      },
    },
    { body: { allowed_mentions: { users: ["9"], replied_user: true } } },
  ]);
  expect(await bot.messages[0]!.files[0]!.text()).toBe("All good");
});

test("over HTTP, it uploads blobs and bytes", async () => {
  const requests: TestRequest[] = [];
  const news = http.command({
    ...start,
    async run({ bot }) {
      const files = [
        { name: "blob.txt", attachment: new Blob(["From a blob"]) },
        { name: "bytes.txt", attachment: new TextEncoder().encode("From bytes") },
      ];
      await bot.send("7", { content: "<@9>", files, allowed_mentions: { users: ["9"] } });
      return "Done.";
    },
  });
  const bot = httpBot({ commands: [news], onRequest: (request) => void requests.push(request) });
  await bot.command("start");
  expect(requests).toMatchObject([{ body: { allowed_mentions: { users: ["9"] } } }]);
  const files = bot.messages[0]!.files.map((file) => file.text());
  expect(await Promise.all(files)).toEqual(["From a blob", "From bytes"]);
});

test("a task and other code can use it", async () => {
  const state = createMemoryStore();
  const remind = gateway.task({ id: "remind", run: ({ bot }) => bot.send("7", "Stretch!") });
  const later = http.task({ id: "remind", run: ({ bot }) => bot.send("7", "Stretch!") });
  const discordJs = testBot({
    modules: [
      {
        tasks: [remind],
        commands: [gateway.command({ ...start, run: () => remind.schedule({ in: "1h" }) })],
      },
    ],
  });
  const overHttp = httpBot({
    state,
    tasks: [later],
    commands: [http.command({ ...start, run: ({ schedule }) => schedule(later, { in: "1h" }) })],
  });
  expect(() => discordJs.app.bot).toThrow("Attach Harmonia before using `bot` or `api`");
  for (const bot of [discordJs, overHttp]) {
    await bot.command("start");
    await bot.runTasks();
  }
  await discordJs.app.bot.send("7", "A new version is out!");
  await overHttp.app.bot().send("7", "A new version is out!");
  for (const { messages } of [discordJs, overHttp])
    expect(messages).toMatchObject([{ content: "Stretch!" }, { content: "A new version is out!" }]);
});

describe("over HTTP, buttons without an interaction", () => {
  const rate = http.button({
    id: "rate",
    state: z.object({ order: z.string() }),
    run: ({ state }) => `Thanks for rating order ${state.order}!`,
  });
  const sam = { username: "sam", id: "1234" };
  const env = {} as http.HttpEnv;

  test("a task sends one to a user", async () => {
    const ask = http.task({
      id: "ask",
      async run({ bot, make }) {
        const options = { label: "Rate it", ownerId: sam.id, state: { order: "7" } };
        await bot.send("7", { components: [ui.row(await make(rate, options))] });
      },
    });
    const order = http.command({ ...start, run: ({ schedule }) => schedule(ask, { in: "1h" }) });
    const bot = httpBot({ commands: [order], components: [rate], tasks: [ask] });
    await bot.command("start");
    await bot.runTasks();
    const [message] = bot.messages;
    const refused = await message!.click("Rate it", { as: { username: "alex" } });
    expect(refused.content).toBe("This interaction belongs to someone else.");
    const thanks = await message!.click("Rate it", { as: sam });
    expect(thanks.content).toBe("Thanks for rating order 7!");
  });

  test("other code sends one to everyone", async () => {
    const hello = http.command({ ...start, run: () => "Hello!" });
    const bot = httpBot({ commands: [hello], components: [rate] });
    await bot.command("start");
    const options = { label: "Rate it", shared: true, state: { order: "7" } } as const;
    const button = await bot.app.make(env, rate, options);
    await bot.app.bot().send("7", { components: [ui.row(button)] });
    for (const as of [sam, { username: "alex" }]) {
      const thanks = await bot.messages[0]!.click("Rate it", { as });
      expect(thanks.content).toBe("Thanks for rating order 7!");
    }
  });

  test("they have to be registered, and belong to someone", async () => {
    const { app } = httpBot({ components: [rate] });
    const other = http.button({ id: "other", run: () => "Hi!" });
    await expect(app.make(env, other, { label: "Hi", shared: true })).rejects.toThrow(
      "Register other in `components` before using it",
    );
    const nobody = { label: "Rate it", state: { order: "7" } };
    // @ts-expect-error nobody could click it
    await expect(app.make(env, rate, nobody)).rejects.toThrow("requires an owner");
    http.task({
      id: "ask",
      // @ts-expect-error nobody could click it
      run: ({ make }) => make(rate, nobody),
    });
  });
});
