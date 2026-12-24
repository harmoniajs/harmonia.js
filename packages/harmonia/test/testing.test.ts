import { describe, expect, test } from "bun:test";
import { ChannelType, ComponentType, MessageFlags } from "discord-api-types/v10";
import { Events, MessageFlags as Flags, type GuildMember } from "discord.js";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import { testBot, type TestRequest } from "../src/testing.js";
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

const about = { description: "A command" };
const mod = { username: "alex", permissions: ["BanMembers"] } as const;

describe.each(runtimes)("over $runtime", (library) => {
  const { button, command, ephemeral, field, messageCommand, modal, option } = library;
  const { stringSelect, userCommand, userSelect, testBot } = library;

  const wave = button({ id: "wave", run: ({ interaction }) => `${nameOf(interaction)} waved.` });
  const greet = command({
    ...about,
    name: "greet",
    options: { name: option.string("Who to greet") },
    async run({ make, options }) {
      const buttons = ui.row(await make(wave, { label: "Wave" }));
      return { content: `Hello, ${options.name}!`, components: [buttons] };
    },
  });
  const greetings = { commands: [greet], components: [wave] };

  test("runs a command and clicks its button", async () => {
    const bot = testBot({ modules: [greetings] });

    const reply = await bot.command("greet", { name: "Sam" });
    expect(reply).toMatchObject({ content: "Hello, Sam!", ephemeral: false, followUps: [] });

    expect(await reply.click("Wave")).toMatchObject({ content: "user waved." });
    const refusal = await reply.click("Wave", { as: { username: "alex" } });
    expect(refusal).toMatchObject({
      content: "This interaction belongs to someone else.",
      ephemeral: true,
    });
  });

  test("lets several bots use the same module", async () => {
    const [first, second] = [testBot({ modules: [greetings] }), testBot({ modules: [greetings] })];
    const reply = await first.command("greet", { name: "Sam" });
    await second.command("greet", { name: "Alex" });
    expect(await reply.click("Wave")).toMatchObject({ content: "user waved." });
  });

  test("sends each kind of option", async () => {
    let received: any;
    const everything = command({
      ...about,
      name: "everything",
      options: {
        text: option.string("Text"),
        count: option.integer("Count"),
        ratio: option.number("Ratio"),
        loud: option.boolean("Loud"),
        user: option.user("User"),
        role: option.role("Role"),
        channel: option.channel("Channel", { channelTypes: [ChannelType.GuildVoice] }),
        someone: option.mentionable("Someone"),
        something: option.mentionable("Something"),
        file: option.attachment("File"),
        skipped: option.string("Skipped").optional(),
      },
      run({ options }) {
        received = options;
        return "Done.";
      },
    });
    await testBot({ modules: [{ commands: [everything] }] }).command("everything", {
      text: "hi",
      count: 2,
      ratio: 0.5,
      loud: false,
      user: { username: "sam" },
      role: { name: "Mods" },
      channel: { name: "Voice" },
      someone: { id: "7", username: "alex" },
      something: { name: "Mods" },
      file: { filename: "cat.png", size: 5 },
    });

    expect(received).toMatchObject({ text: "hi", count: 2, ratio: 0.5, loud: false });
    expect(received.skipped).toBeUndefined();
    expect(received.user).toMatchObject({ username: "sam", id: expect.any(String) });
    expect(received.role).toMatchObject({ name: "Mods" });
    expect(received.channel).toMatchObject({ name: "Voice", type: ChannelType.GuildVoice });
    expect(received.someone).toMatchObject({ id: "7" });
    expect(received.something.id).toBe(received.role.id);
    expect(received.file).toMatchObject({ size: 5, url: expect.stringContaining("cat.png") });
  });

  test("runs subcommands by their full name", async () => {
    const add = command({
      ...about,
      name: "add",
      options: { role: option.role("The role") },
      run: ({ options }) => `Added ${options.role.name}.`,
    });
    const show = command({ ...about, name: "show", run: () => "No roles." });
    const config = command({
      ...about,
      name: "config",
      commands: [show],
      groups: [command.group({ ...about, name: "roles", commands: [add] })],
    });
    const bot = testBot({ modules: [{ commands: [config] }] });

    const reply = await bot.command("config roles add", { role: { name: "Mods" } });
    expect(reply.content).toBe("Added Mods.");
    expect((await bot.command("config show")).content).toBe("No roles.");
    await expect(bot.command("config roles")).rejects.toThrow(
      'There is no "config roles" command, only "config show" and "config roles add"',
    );
  });

  test("runs commands in the menus of users and messages", async () => {
    const inspect = userCommand({ name: "Inspect", run: ({ target }) => `${target.username}?` });
    const quote = messageCommand({
      name: "Quote",
      run: ({ target }) => `${target.author.username}: ${target.content}`,
    });
    const bot = testBot({ modules: [{ commands: [inspect, quote] }] });

    expect((await bot.userCommand("Inspect", { username: "sam" })).content).toBe("sam?");
    const message = { content: "Buy now!", author: { username: "sam" } };
    expect((await bot.messageCommand("Quote", message)).content).toBe("sam: Buy now!");
    await expect(bot.userCommand("Report")).rejects.toThrow(
      'There is no "Report" command, only "Inspect"',
    );
  });

  test("says what to call for another kind of command", async () => {
    const roles = command({ ...about, name: "roles", run: () => "No roles." });
    const config = command({ ...about, name: "config", commands: [roles] });
    const inspect = userCommand({ name: "Inspect", run: () => "A person" });
    const quote = messageCommand({ name: "Quote", run: () => "A message" });
    const both = messageCommand({ name: "Inspect", run: () => "A message" });
    const bot = testBot({ modules: [{ commands: [config, inspect, quote, both] }] });

    await expect(bot.command("Quote")).rejects.toThrow('Use `messageCommand()` for "Quote"');
    await expect(bot.userCommand("Quote")).rejects.toThrow('Use `messageCommand()` for "Quote"');
    await expect(bot.command("Inspect")).rejects.toThrow('Use `userCommand()` for "Inspect"');
    await expect(bot.messageCommand("config roles")).rejects.toThrow(
      'Use `command()` for "config roles"',
    );
    expect((await bot.userCommand("Inspect")).content).toBe("A person");
    expect((await bot.messageCommand("Inspect")).content).toBe("A message");
  });

  test("types in an option with autocomplete", async () => {
    const search = command({
      ...about,
      name: "search",
      options: { limit: option.integer("Limit").optional(), title: option.string("Title") },
      autocomplete: {
        title: ({ value, options }) => [{ name: `${value} (${options.limit})`, value }],
      },
      run: () => "Found it.",
    });
    const bot = testBot({ modules: [{ commands: [search] }] });

    const choices = await bot.autocomplete("search", { limit: 3, title: "har" });
    expect(choices).toEqual([{ name: "har (3)", value: "har" }]);
    await expect(bot.autocomplete("search", { title: "har", limit: 3 })).rejects.toThrow(
      '"limit" has no autocomplete',
    );
  });

  test("only sends what Discord would", async () => {
    const roll = command({
      ...about,
      name: "roll",
      options: {
        sides: option.integer("Sides", { minValue: 2, maxValue: 100 }),
        note: option.string("Note", { maxLength: 5 }).optional(),
        color: option
          .string("Color", { choices: ["red", "blue"].map((name) => ({ name, value: name })) })
          .optional(),
        by: option.user("By").optional(),
      },
      run: () => "4",
    });
    const bot = testBot({ modules: [{ commands: [roll] }] });
    const refusal = (options: object) =>
      bot.command("roll", { sides: 6, ...options }).catch((error: Error) => error.message);

    expect(await refusal({ sides: undefined })).toBe('Fill in "sides"');
    expect(await refusal({ side: 6 })).toBe(
      'There is no "side" option, only "sides", "note", "color", and "by"',
    );
    expect(await refusal({ sides: 1 })).toBe('"sides" takes a whole number, 2 to 100, not 1');
    expect(await refusal({ sides: 2.5 })).toBe('"sides" takes a whole number, 2 to 100, not 2.5');
    expect(await refusal({ note: "too long" })).toBe(
      '"note" takes text, up to 5 characters, not "too long"',
    );
    expect(await refusal({ color: "green" })).toBe('"color" takes "red" or "blue", not "green"');
    expect(await refusal({ by: "sam" })).toBe(
      '"by" takes a user, such as { username: "sam" }, not "sam"',
    );
    expect(await refusal({})).toMatchObject({ content: "4" });
  });

  test("waits for a deferred command", async () => {
    const slow = command({
      ...about,
      name: "slow",
      defer: true,
      ephemeral: true,
      async run() {
        await Bun.sleep(5);
        return "Done.";
      },
    });
    const reply = await testBot({ modules: [{ commands: [slow] }] }).command("slow");
    expect(reply).toMatchObject({ content: "Done.", ephemeral: true, followUps: [] });
  });

  test("gives the other messages as follow-ups", async () => {
    const long = command({
      ...about,
      name: "long",
      defer: true,
      run: () => `${"a".repeat(2000)}${"b".repeat(2000)}c`,
    });
    const secret = command({
      ...about,
      name: "secret",
      defer: true,
      run: () => ephemeral("The code is 1234."),
    });
    const bot = testBot({ modules: [{ commands: [long, secret] }] });

    const { content, followUps } = await bot.command("long");
    expect(content).toBe("a".repeat(2000));
    expect(followUps.map((message) => message.content)).toEqual(["b".repeat(2000), "c"]);
    expect(await bot.command("secret")).toMatchObject({
      content: "The code is 1234.",
      ephemeral: true,
      followUps: [],
    });
  });

  test("changes a reply when the bot edits it", async () => {
    let count = 0;
    const counter = async (make: any) => ({
      content: `Clicked ${count} times`,
      components: [ui.row(await make(more, { label: "More" }))],
    });
    const more: any = button({
      id: "more",
      update: true,
      run({ make }) {
        count++;
        return counter(make);
      },
    });
    const open = command({ ...about, name: "count", run: ({ make }) => counter(make) });
    const bot = testBot({ modules: [{ commands: [open], components: [more] }] });

    const reply = await bot.command("count");
    expect(await reply.click("More")).toMatchObject({ content: "Clicked 1 times" });
    await reply.click("More");
    expect(reply.content).toBe("Clicked 2 times");
  });

  test("picks values in select menus", async () => {
    const size = stringSelect({
      id: "size",
      value: z.enum(["small", "large"]),
      run: ({ values }) => values.join(" and "),
    });
    const invite = userSelect({
      id: "invite",
      run: ({ values }) => values.map((value: any) => (value.user ?? value).username).join(", "),
    });
    const open = command({
      ...about,
      name: "open",
      async run({ make }) {
        const options = [
          { label: "Small", value: "small" },
          { label: "Large", value: "large" },
        ];
        const sizes = await make(size, { placeholder: "Size", options, maxValues: 2 });
        return { components: [ui.row(sizes), ui.row(await make(invite))] } as any;
      },
    });
    const bot = testBot({ modules: [{ commands: [open], components: [size, invite] }] });
    const reply = await bot.command("open");

    expect((await reply.select("Size", "large")).content).toBe("large");
    expect((await reply.select("Size", ["large", "small"])).content).toBe("large and small");
    const sam = { username: "sam" };
    expect((await reply.select("Make a selection", sam)).content).toBe("sam");

    await expect(reply.select("Size", "huge")).rejects.toThrow(
      '"Size" takes "small" or "large", not "huge"',
    );
    await expect(reply.select("Make a selection", [sam, sam])).rejects.toThrow(
      '"Make a selection" takes 1 values, not 2',
    );
    await expect(reply.select("Color", "red")).rejects.toThrow(
      'There is no "Color" menu, only "Size" and "Make a selection"',
    );
  });

  test("fills in a modal", async () => {
    let received: any;
    const form = modal({
      id: "report",
      title: "Report",
      fields: {
        player: field.user("Who?"),
        reason: field.select("Why?", { options: ["Spam", "Cheating"] }),
        rules: field.checkboxes("Rules", { options: ["1", "2", "3"], max: 2 }).optional(),
        severity: field.radio("How bad?", { options: ["Low", "High"] }).optional(),
        details: field.paragraph("Details", { value: "No details", maxLength: 20 }),
        links: field.text("Links").optional(),
        block: field.checkbox("Block them", { default: true }),
        anonymous: field.checkbox("Anonymous"),
        color: field.color("Color", { default: 0x5865f2 }),
        proof: field.files("Proof"),
      },
      run({ fields }) {
        received = fields;
        return "Thanks.";
      },
    });
    const report = command({ ...about, name: "report", run: ({ open }) => open(form) });
    const bot = testBot({ modules: [{ commands: [report], components: [form] }] });
    const opened = await bot.command("report");
    expect(opened).toMatchObject({ content: "", modal: { title: "Report" } });

    const required = {
      player: { username: "sam" },
      reason: "Spam",
      proof: [{ filename: "a.png" }, { filename: "b.png" }],
    };
    expect((await opened.submit(required)).content).toBe("Thanks.");
    expect(received).toMatchObject({
      player: { username: "sam" },
      reason: "Spam",
      details: "No details",
      block: true,
      anonymous: false,
      color: 0x5865f2,
      proof: [{ url: expect.stringMatching("a.png") }, { url: expect.stringMatching("b.png") }],
    });
    expect(received).toMatchObject({ rules: undefined, severity: undefined, links: undefined });

    await opened.submit({ ...required, rules: ["1", "3"], severity: "High", block: false });
    expect(received).toMatchObject({ rules: ["1", "3"], severity: "High", block: false });

    const refusal = (fields: object) =>
      opened.submit({ ...required, ...fields }).catch((error: Error) => error.message);
    expect(await refusal({ details: "" })).toBe('Fill in "details"');
    expect(await refusal({ rules: ["1", "2", "3"] })).toBe('"rules" takes 1 to 2 values, not 3');
    expect(await refusal({ reason: "Bored" })).toBe(
      '"reason" takes "Spam" or "Cheating", not "Bored"',
    );
    expect(await refusal({ name: "sam" })).toStartWith('There is no "name" field, only "player"');
  });

  test("submits a modal under a message", async () => {
    const rename = modal({
      id: "rename",
      title: "Rename",
      fields: { name: field.text("Name") },
      run: ({ fields }) => (fields.name === "Rex" ? undefined : `Called ${fields.name}`),
    });
    const edit = button({ id: "edit", run: ({ open }) => open(rename) });
    const show = command({
      ...about,
      name: "show",
      run: async ({ make }) => ({
        content: "Called Rex",
        components: [ui.row(await make(edit, { label: "Rename" }))],
      }),
    });
    const bot = testBot({ modules: [{ commands: [show], components: [edit, rename] }] });

    const reply = await bot.command("show");
    const form = await reply.click("Rename");
    expect(form).toMatchObject({ content: "Called Rex", modal: { title: "Rename" } });
    expect((await form.submit({ name: "Max" })).content).toBe("Called Max");
    const unchanged = await form.submit({ name: "Rex" });
    expect(unchanged).toMatchObject({ content: "Called Rex", modal: undefined });
  });

  test("only uses what's on the message", async () => {
    const buy = button({ id: "buy", state: z.string(), run: ({ state }) => `Bought ${state}.` });
    const shop = command({
      ...about,
      name: "shop",
      async run({ make }) {
        const items = ["tea", "milk"].map((state) => make(buy, { label: "Buy", state }));
        const sold = await make(buy, { label: "Sold out", state: "rice", disabled: true });
        const like = await make(buy, { emoji: "👍", state: "likes" });
        return { content: "Shop", components: [ui.row(...(await Promise.all(items)), sold, like)] };
      },
    });
    const help = command({ ...about, name: "help", run: () => "A shop." });
    const bot = testBot({ modules: [{ commands: [shop, help], components: [buy] }] });
    const reply = await bot.command("shop");

    expect((await reply.click("Buy", { index: 1 })).content).toBe("Bought milk.");
    expect((await reply.click("👍")).content).toBe("Bought likes.");
    await expect(reply.click("Buy")).rejects.toThrow(
      'There are 2 "Buy" buttons. Set `index` to pick one',
    );
    await expect(reply.click("Sold out")).rejects.toThrow('The "Sold out" button is disabled');
    const text = await bot.command("help");
    await expect(text.click("Buy")).rejects.toThrow('There is no "Buy" button');
    await expect(text.submit()).rejects.toThrow(
      'The bot didn\'t open a modal. It replied "A shop."',
    );
  });

  test("reads Components V2 and files", async () => {
    const chart = command({
      ...about,
      name: "chart",
      async run({ make }) {
        const { components, flags } = ui.message(
          "# Sales",
          ui.container("Up 5%", ui.section("**Today**", await make(wave, { label: "Wave" }))),
        );
        const files = [{ name: "sales.csv", attachment: Buffer.from("day,sales\n1,5") }];
        return { components, flags, files } as any;
      },
    });
    const bot = testBot({ modules: [{ commands: [chart], components: [wave] }] });

    const reply = await bot.command("chart");
    expect(reply.content).toBe("# Sales\nUp 5%\n**Today**");
    expect(reply.components.map(({ type }) => type)).toEqual([
      ComponentType.TextDisplay,
      ComponentType.Container,
    ]);
    expect(reply.files).toHaveLength(1);
    expect(reply.files[0]!.name).toBe("sales.csv");
    expect(await reply.files[0]!.text()).toBe("day,sales\n1,5");
    expect((await reply.click("Wave")).content).toBe("user waved.");
  });

  test("sends who uses a command, and where", async () => {
    const whoami = command({
      ...about,
      name: "whoami",
      run({ interaction }) {
        const { member, channel } = interaction as any;
        const permissions = member?.permissions?.bitfield ?? member?.permissions;
        return [nameOf(interaction), channel?.name ?? "DM", permissions ?? "none"].join(" ");
      },
    });
    const bot = testBot({ modules: [{ commands: [whoami] }] });

    expect((await bot.command("whoami")).content).toBe("user general 0");
    expect((await bot.command("whoami", {}, { as: mod })).content).toBe("alex general 4");
    expect((await bot.command("whoami", {}, { dm: true })).content).toBe("user DM none");
    const channel = { name: "news" };
    expect((await bot.command("whoami", {}, { channel })).content).toBe("user news 0");
  });

  test("answers with the bot's error handling", async () => {
    const { logger, logged } = errorLog();
    const crash = command({
      ...about,
      name: "crash",
      run() {
        throw new Error("Out of tea");
      },
    });
    const modules = [{ commands: [crash] }];

    const reply = await testBot({ modules, logger }).command("crash");
    expect(reply).toMatchObject({ content: "Something went wrong.", ephemeral: true });
    expect(logged).toHaveLength(1);
    const handled = testBot({ modules, logger, onError: ({ error }) => error.message });
    expect((await handled.command("crash")).content).toBe("Out of tea");
  });
});

/** The username, wherever the runtime puts it. */
const nameOf = ({ user, member }: any): string => (user ?? member.user).username;

describe("over Gateway", () => {
  const { command, userCommand } = gateway;

  test("logs in, sets up modules and cleans them up", async () => {
    const events: string[] = [];
    const bot = testBot({
      modules: [
        {
          setup({ client }) {
            client.once(Events.ClientReady, ({ user }) => void events.push(`${user.tag} is ready`));
            return () => void events.push("cleaned up");
          },
          commands: [command({ ...about, name: "ping", run: () => "Pong!" })],
        },
      ],
    });
    expect(bot.client.isReady()).toBe(false);
    await bot.command("ping");
    expect(bot.client.isReady()).toBe(true);
    await bot.stop();
    expect(events).toEqual(["bot is ready", "cleaned up"]);
    await testBot({ modules: [] }).stop();
  });

  test("puts members, roles and channels in the client's cache", async () => {
    let received: any;
    const look = command({
      ...about,
      name: "look",
      run({ interaction }) {
        received = interaction;
        return "Done.";
      },
    });
    const bot = testBot({ modules: [{ commands: [look] }] });
    await bot.command("look", {}, { as: { ...mod, roles: [{ id: "77", name: "Mods" }] } });

    const member: GuildMember = received.member;
    expect(received.inCachedGuild()).toBe(true);
    expect(received.channel.name).toBe("general");
    expect(member.permissions.has("BanMembers")).toBe(true);
    expect(member.permissions.has("KickMembers")).toBe(false);
    expect(member.roles.cache.get("77")?.name).toBe("Mods");
    expect(member.guild.members.me?.permissions.has("BanMembers")).toBe(true);
  });

  const ban = userCommand({
    name: "Ban",
    async run({ interaction, target }) {
      await interaction.guild?.members.ban(target, { reason: "Spam" });
      return `Banned ${target.username}.`;
    },
  });

  test("has no text if the bot deletes its reply", async () => {
    const vanish = gateway.command({
      ...about,
      name: "vanish",
      async run({ interaction }) {
        const reply = await interaction.reply("Gone in a second.");
        await interaction.deleteReply();
        await expect(interaction.fetchReply()).rejects.toThrow("Unknown Message");
        return reply;
      },
    });
    const bot = testBot({ modules: [{ commands: [vanish] }] });
    expect(await bot.command("vanish")).toMatchObject({ content: "", followUps: [] });
  });

  test("hands other requests to `onRequest`", async () => {
    const requests: TestRequest[] = [];
    const bot = testBot({
      modules: [{ commands: [ban] }],
      onRequest: (request) => void requests.push(request),
    });
    const reply = await bot.userCommand("Ban", { id: "7", username: "sam" });
    expect(reply.content).toBe("Banned sam.");
    expect(requests).toEqual([
      { method: "PUT", path: expect.stringMatching(/^\/guilds\/\d+\/bans\/7$/), body: {} },
    ]);
  });

  test("lets the bot send and edit messages elsewhere", async () => {
    const sent: string[] = [];
    const warn = command({
      ...about,
      name: "warn",
      options: {
        player: gateway.option.user("Who to warn"),
        log: gateway.option.channel("Where to log it"),
      },
      async run({ options: { player, log } }) {
        await player.send("Stop it.");
        if (!("send" in log)) return "Can't send messages there.";
        const entry = await log.send("Warned someone.");
        return (await entry.edit(`Warned ${player.username}.`)).content;
      },
    });
    const bot = testBot({
      modules: [{ commands: [warn] }],
      onRequest: ({ body }) => void sent.push(body.content),
    });
    const values = { player: { username: "sam" }, log: { name: "log" } };
    expect((await bot.command("warn", values)).content).toBe("Warned sam.");
    expect(sent).toEqual(["Stop it.", "Warned someone."]);
    expect(bot.messages).toMatchObject([{ content: "Stop it." }, { content: "Warned sam." }]);
  });

  test("clicks buttons in threads", async () => {
    const close = gateway.button({
      id: "close",
      run({ interaction: { channel, user } }) {
        if (!channel?.isThread()) return "This isn't a ticket.";
        return `${user.username} closed ${channel.name} in ${channel.parent?.name}.`;
      },
    });
    const open = command({
      ...about,
      name: "open",
      async run({ interaction: { channel } }) {
        if (channel?.type !== ChannelType.GuildText) return "Use this in a text channel.";
        const thread = await channel.threads.create({ name: "ticket" });
        const button = await close.make({ shared: true, label: "Close" });
        await thread.send({ content: "What's wrong?", components: [ui.row(button)] });
        return "Opened a ticket.";
      },
    });
    const bot = testBot({ modules: [{ commands: [open], components: [close] }] });

    expect((await bot.command("open")).content).toBe("Opened a ticket.");
    const ticket = bot.messages[0]!;
    expect(ticket.content).toBe("What's wrong?");
    const closed = await ticket.click("Close", { as: { username: "sam" } });
    expect(closed.content).toBe("sam closed ticket in general.");

    for (const channel of [{ name: "ticket" }, { name: "Voice", type: ChannelType.GuildVoice }])
      expect((await bot.command("open", {}, { channel })).content).toBe(
        "Use this in a text channel.",
      );
  });

  test("clicks buttons on direct messages", async () => {
    const join = gateway.button({
      id: "join",
      run: ({ interaction }) =>
        interaction.inGuild() ? "Not here." : `Welcome, ${interaction.user.username}!`,
    });
    const invite = command({
      ...about,
      name: "invite",
      options: { player: gateway.option.user("Who to invite") },
      async run({ options: { player } }) {
        const button = await join.make({ ownerId: player.id, label: "Join" });
        await player.send({ content: "Join us?", components: [ui.row(button)] });
        return "Invited.";
      },
    });
    const bot = testBot({ modules: [{ commands: [invite], components: [join] }] });
    await bot.command("invite", { player: { username: "sam" } });
    expect((await bot.messages[0]!.click("Join")).content).toBe("Welcome, sam!");
  });

  test("gives the bot what `onRequest` returns", async () => {
    const lookup = command({
      ...about,
      name: "lookup",
      run: async ({ interaction }) => (await interaction.client.users.fetch("7")).username,
    });
    const bot = testBot({
      modules: [{ commands: [lookup] }],
      onRequest: ({ path }) => ({ id: path.split("/").at(-1), username: "sam" }),
    });
    expect((await bot.command("lookup")).content).toBe("sam");
  });

  test("fails other requests without `onRequest`", async () => {
    const { logger, logged } = errorLog();
    const bot = testBot({ modules: [{ commands: [ban] }], logger });
    const reply = await bot.userCommand("Ban", { username: "sam" });
    expect(reply.content).toBe("Something went wrong.");
    expect(logged[0]!.error.message).toMatch(
      /^The bot sent PUT .+ Answer it with `onRequest` in testBot\(\)$/,
    );
  });

  test("lets a modal update the message under it", async () => {
    const rename = gateway.modal({
      id: "rename",
      title: "Rename",
      fields: { name: gateway.field.text("Name") },
      async run({ interaction, fields }) {
        if (interaction.isFromMessage()) await interaction.update(`Called ${fields.name}`);
      },
    });
    const edit = gateway.button({ id: "edit", run: ({ open }) => open(rename) });
    const show = command({
      ...about,
      name: "show",
      run: async ({ make }) => ({
        content: "Called Rex",
        components: [ui.row(await make(edit, { label: "Rename" }))],
      }),
    });
    const bot = testBot({ modules: [{ commands: [show], components: [edit, rename] }] });

    const reply = await bot.command("show");
    await (await reply.click("Rename")).submit({ name: "Max" });
    expect(reply.content).toBe("Called Max");
  });

  test("understands Discord.js replies", async () => {
    const manual = command({
      ...about,
      name: "manual",
      async run({ interaction }) {
        await interaction.reply({ content: "One", flags: Flags.Ephemeral });
        await interaction.editReply("Two");
        const more = await interaction.followUp("Three");
        await more.edit(`${more.content}, ${(await interaction.fetchReply()).content}`);
        return more;
      },
    });
    const reply = await testBot({ modules: [{ commands: [manual] }] }).command("manual");
    expect(reply).toMatchObject({ content: "Two", ephemeral: true });
    expect(reply.followUps).toMatchObject([{ content: "Three, Two", ephemeral: false }]);
  });
});

describe("over HTTP", () => {
  test("passes `env` to handlers", async () => {
    const env: object = { GREETING: "Hey!" };
    const greet = http.command({
      ...about,
      name: "greet",
      run: ({ env }) => Reflect.get(env, "GREETING"),
    });
    const reply = await httpBot({ commands: [greet], env }).command("greet");
    expect(reply.content).toBe("Hey!");
  });

  test("keeps what an edit leaves out", async () => {
    const pin = http.button({
      id: "pin",
      update: true,
      run: () => ({ embeds: [{ title: "Pinned" }], flags: MessageFlags.SuppressEmbeds }),
    });
    const note = http.command({
      ...about,
      name: "note",
      run: async ({ make }) => ({
        content: "Note",
        components: [ui.row(await make(pin, { label: "Pin" }))],
      }),
    });
    const bot = httpBot({ commands: [note], components: [pin] });
    const reply = await bot.command("note");
    await reply.click("Pin");
    expect(reply).toMatchObject({ content: "Note", embeds: [{ title: "Pinned" }] });
    expect(reply.components).toHaveLength(1);
  });
});
