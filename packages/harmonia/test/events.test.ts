import { expect, test } from "bun:test";
import { Client, Events, type Message } from "discord.js";
import { command, defineModule, event, guard, Harmonia, task } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot } from "../src/testing.js";
import { errorLog } from "./error-log.js";

const lobby = "5";

test("runs every module's handler with Discord.js's arguments", async () => {
  const joined: string[] = [];
  const welcome = event({
    type: Events.GuildMemberAdd,
    run: ({ bot }, member) => bot.send(lobby, `Welcome, ${member}!`),
  });
  const audit = event({
    type: Events.GuildMemberAdd,
    run(_, member) {
      const { displayName, guild, permissions } = member;
      joined.push(`${displayName} joined ${guild.name}`, String(permissions.has("BanMembers")));
    },
  });
  const bot = testBot({ modules: [{ events: [welcome] }, { events: [audit] }] });
  await bot.event(Events.GuildMemberAdd, {
    user: { id: "7", username: "sam", permissions: ["BanMembers"] },
  });
  expect(bot.messages.map(({ content }) => content)).toEqual(["Welcome, <@7>!"]);
  expect(joined).toEqual(["sam joined Server", "true"]);
});

test("passes on every argument, such as both versions of an edited message", async () => {
  const edits: unknown[] = [];
  const track = event({
    type: Events.MessageUpdate,
    run: (_, before, after) => void edits.push([before.content, after.content]),
  });
  const see = event({ type: Events.MessageCreate, run() {} });
  const bot = testBot({ modules: [{ events: [track, see] }] });
  await bot.event(Events.MessageCreate, { id: "8", content: "teh" });
  await bot.event(Events.MessageUpdate, { id: "8", content: "the" });
  await bot.event(Events.MessageUpdate, { id: "9", content: "new" });
  expect(edits).toEqual([
    ["teh", "the"],
    [null, "new"],
  ]);
});

test("logs what a handler throws, and the bot stays online", async () => {
  const { logged, logger } = errorLog();
  const names: string[] = [];
  const error = new Error("database down");
  const throws = event({
    type: Events.MessageCreate,
    run() {
      throw error;
    },
  });
  const rejects = event({ type: Events.MessageCreate, run: () => Promise.reject(error) });
  const bot = testBot({
    modules: [defineModule({ name: "chat", events: [throws, rejects] }), { events: [throws] }],
    logger(name) {
      names.push(name);
      return logger(name);
    },
    guards: [
      guard(() => {
        throw new Error("interaction guard");
      }),
    ],
    onError: () => "interaction error",
  });
  await bot.event(Events.MessageCreate, { content: "Hi!" });
  const failure = { handler: "messageCreate", error };
  expect(logged).toEqual([failure, failure, failure]);
  expect(names.toSorted()).toEqual(["chat", "chat", "messageCreate"]);
  expect(bot.messages).toBeEmpty();
});

test("detach stops new events and waits for the running ones", async () => {
  const saving = Promise.withResolvers<void>();
  const order: string[] = [];
  const save = event({
    type: Events.MessageCreate,
    async run(_, message) {
      await saving.promise;
      order.push(message.content);
    },
  });
  const app = new Harmonia({
    state: createMemoryStore(),
    modules: [{ events: [save], setup: () => () => void order.push("database closed") }],
  });
  const client = new Client({ intents: ["GuildMessages"] });
  const detach = await app.attach(client);
  client.emit(Events.MessageCreate, { content: "saved" } as Message<true>);
  const detached = detach();
  expect(client.listenerCount(Events.MessageCreate)).toBe(0);
  saving.resolve();
  await detached;
  expect(order).toEqual(["saved", "database closed"]);
});

test("warns about an intent that's missing", async () => {
  const { warned } = await attach([]);
  expect(warned).toEqual([
    "guildMemberAdd needs the GuildMembers intent",
    "messageCreate needs the GuildMessages or DirectMessages intent",
  ]);
  expect((await attach(["GuildMembers", "DirectMessages"])).warned).toEqual([]);

  async function attach(intents: ("GuildMembers" | "DirectMessages")[]) {
    const warned: unknown[] = [];
    const types = [Events.GuildMemberAdd, Events.MessageCreate, Events.ClientReady] as const;
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: [{ events: types.map((type) => event({ type, run() {} })) }],
      logger: () => ({ debug() {}, info() {}, error() {}, warn: (_, text) => warned.push(text) }),
    });
    const detach = await app.attach(new Client({ intents }));
    await detach();
    return { warned };
  }
});

test("a handler for clientReady can schedule a task", async () => {
  const remind = task({ id: "remind", run: ({ bot }) => bot.send(lobby, "I'm back!") });
  const ready = event({
    type: Events.ClientReady,
    run: () => remind.schedule({ in: "1h" }),
  });
  const ping = command({ name: "ping", description: "Ping", run: () => "Pong!" });
  const bot = testBot({ modules: [{ commands: [ping], events: [ready], tasks: [remind] }] });
  await bot.command("ping");
  await bot.runTasks();
  expect(bot.messages[0]?.content).toBe("I'm back!");
});

test("the test bot sends messages from servers, other channels and DMs", async () => {
  const seen: unknown[] = [];
  const read = event({
    type: Events.MessageCreate,
    run(_, { author, channelId, guild, member }) {
      const mod = member?.permissions.has("BanMembers");
      seen.push([author.username, guild?.name, channelId === lobby, mod]);
    },
  });
  const bot = testBot({ modules: [{ events: [read] }] });
  const author = { username: "alex", permissions: ["BanMembers"] } as const;
  await bot.event(Events.MessageCreate, { author });
  await bot.event(Events.MessageCreate, { author, channel_id: lobby });
  await bot.event(Events.MessageCreate, { author, guild_id: undefined, channel_id: "77" });
  expect(seen).toEqual([
    ["alex", "Server", false, true],
    ["alex", "Server", true, true],
    ["alex", undefined, false, undefined],
  ]);
});

test("the test bot sends events about things that Discord.js hasn't cached", async () => {
  const seen: unknown[] = [];
  const left = event({
    type: Events.GuildMemberRemove,
    run: (_, { user, partial }) => void seen.push([user.username, partial]),
  });
  const reacted = event({
    type: Events.MessageReactionAdd,
    run: (_, { emoji, message }, { id }) => void seen.push([emoji.name, message.id, id]),
  });
  const role = event({
    type: Events.GuildRoleCreate,
    run: (_, { name }) => void seen.push(name),
  });
  const bot = testBot({ modules: [{ events: [left, reacted, role] }] });
  await bot.event(Events.GuildMemberRemove, { user: { username: "sam" } });
  await bot.event(Events.MessageReactionAdd, {
    channel_id: lobby,
    message_id: "8",
    user_id: "7",
    emoji: { name: "👍" },
  });
  await bot.event(Events.GuildRoleCreate, { role: { id: "3", name: "Mods" } });
  expect(seen).toEqual([["sam", true], ["👍", "8", "7"], "Mods"]);
});

test("the test bot says when nothing handles an event", async () => {
  const update = event({ type: Events.GuildMemberUpdate, run() {} });
  const bot = testBot({ modules: [{ events: [update] }] });
  await expect(bot.event(Events.GuildMemberAdd, {})).rejects.toThrow("Unknown event");
  const elsewhere = bot.event(Events.GuildMemberUpdate, { guild_id: "1" });
  await expect(elsewhere).rejects.toThrow("Discord.js ignored guildMemberUpdate");
});
