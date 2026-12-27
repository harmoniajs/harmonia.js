import { expect, test } from "bun:test";
import type { Attachment, User } from "discord.js";
import {
  button,
  channelSelect,
  command,
  defineModule,
  ephemeral,
  field,
  guard,
  mentionableSelect,
  messageCommand,
  modal,
  option,
  pages,
  roleSelect,
  stringSelect,
  task,
  userCommand,
  userSelect,
} from "../src/index.js";
import {
  command as httpCommand,
  defineModule as defineHttpModule,
  ephemeral as httpEphemeral,
  field as httpField,
  option as httpOption,
  pages as httpPages,
  task as httpTask,
} from "../src/http.js";
import { defineI18n, defineLocale } from "../src/i18n.js";
import { z } from "zod";

const users = userSelect({
  id: "types:users",
  run({ values }) {
    const firstId: string | undefined = values[0]?.id;
    return firstId;
  },
});

const roles = roleSelect({
  id: "types:roles",
  run({ values }) {
    const firstId: string | undefined = values[0]?.id;
    return firstId;
  },
});

const channels = channelSelect({
  id: "types:channels",
  run({ values }) {
    const firstId: string | undefined = values[0]?.id;
    return firstId;
  },
});

const mentionables = mentionableSelect({
  id: "types:mentionables",
  run({ values }) {
    const firstId: string | undefined = values[0]?.id;
    return firstId;
  },
});

const choices = stringSelect({
  id: "types:choices",
  value: z.string().transform((value) => value.length),
  run({ values }) {
    const first: number | undefined = values[0];
    return first?.toString();
  },
  onError({ values }) {
    const first: number | undefined = values[0];
    return first?.toString();
  },
});

const form = modal({
  id: "types:form",
  title: "Form",
  fields: {
    title: field.text("Title"),
    notes: field.paragraph("Notes").optional(),
    reason: field.select("Why?", { options: ["spam", "cheating"] }),
    size: field.radio("Size", { options: [{ label: "Small", value: "s" }, "large"] }).optional(),
    extras: field.checkboxes("Extras", { options: ["cheese", "olives"] }),
    agreed: field.checkbox("I agree"),
    player: field.user("Who?"),
    proof: field.files("Screenshots").optional(),
    accent: field.color("Color"),
  },
  run({ fields }) {
    const title: string = fields.title;
    const notes: string | undefined = fields.notes;
    const reason: "spam" | "cheating" = fields.reason;
    const size: "s" | "large" | undefined = fields.size;
    const extras: ("cheese" | "olives")[] = fields.extras;
    const agreed: boolean = fields.agreed;
    const player: User = fields.player;
    const proof: Attachment[] | undefined = fields.proof;
    const accent: number = fields.accent;
    // @ts-expect-error optional fields may be undefined
    const files: Attachment[] = fields.proof;
    // @ts-expect-error not one of the options
    if (fields.reason === "other") return title;
    return [notes, reason, size, extras, agreed, player, proof, accent, files].join();
  },
  onError({ fields }) {
    return fields.notes ?? fields.title;
  },
});

const autocomplete = command({
  name: "typed-autocomplete",
  description: "Typed autocomplete",
  options: {
    query: option.string("Query"),
    count: option.integer("Count"),
  },
  autocomplete: {
    query({ value }) {
      const query: string = value;
      return [{ name: query, value: query }];
    },
    count({ value, options }) {
      const typed: string = value;
      const count: number | undefined = options.count;
      return [{ name: typed, value: count ?? 0 }];
    },
  },
  run() {
    users({});
    roles({});
    channels({});
    mentionables({});
    choices({ options: [{ label: "One", value: "one" }] });
    return form({});
  },
});

const message = messageCommand({
  name: "Typed target",
  run({ target }) {
    return target.id;
  },
  onError({ target }) {
    return target.id;
  },
});

test("public callback and bound component types compile", () => {
  expect([autocomplete.name, message.name]).toEqual(["typed-autocomplete", "Typed target"]);
});

test("a command has to return a reply, and a component doesn't", () => {
  const name = "ping";
  const description = "Ping";

  command({ name, description, run: ({ interaction }) => interaction.reply("Pong") });
  command({ name, description, run: ({ interaction }) => interaction.editReply("Pong") });
  command({ name, description, run: () => "Pong", onError() {} });
  button({ id: "ping", run() {} });
  modal({ id: "ping", title: "Ping", fields: {}, run() {} });

  // @ts-expect-error nothing is returned
  command({ name, description, run() {} });
  // @ts-expect-error nothing is returned
  command({ name, description, async run() {} });
  command({
    name,
    description,
    // @ts-expect-error one branch returns nothing
    run: ({ interaction }) => (interaction.guild ? "Pong" : undefined),
  });
  // @ts-expect-error nothing is returned
  messageCommand({ name, run() {} });
  // @ts-expect-error a user isn't a reply
  userCommand({ name, run: ({ target }) => target });
  // @ts-expect-error a denial needs a reply
  guard(({ deny }) => deny());
});

test("permissions, languages and translated options have to exist", () => {
  const roll = { name: "roll", description: "Roll a die", run: () => "4" };
  const options = { sides: option.integer("How many sides") };
  const de = { name: "würfeln", options: { sides: { name: "seiten" } } };

  command({ ...roll, options, translations: { de } });
  // @ts-expect-error not a permission
  command({ ...roll, permissions: ["BanMember"] });
  // @ts-expect-error not a language in Discord
  command({ ...roll, translations: { german: { name: "würfeln" } } });
  // @ts-expect-error not one of the options
  command({ ...roll, options, translations: { de: { options: { side: { name: "seite" } } } } });
  // @ts-expect-error translating an option doesn't define it
  command({ ...roll, translations: { de }, run: ({ options }) => String(options.sides) });
  // @ts-expect-error Apps menu commands have no description
  userCommand({ name: "Roll", translations: { de: { description: "Würfeln" } }, run: () => "4" });
});

test("an option with choices is typed as their values", () => {
  const share = { name: "share", description: "Share a note" };
  const viewers = {
    choices: [
      { name: "Only me", value: "private" },
      { name: "Everyone", value: "public" },
    ],
  } as const;
  const viewer = option.string("Who can see it", viewers);
  const days = option.integer("For how long", {
    choices: [
      { name: "One day", value: 1 },
      { name: "A week", value: 7 },
    ],
  });

  command({
    ...share,
    options: { viewer, days: days.optional() },
    run({ options }) {
      const forHowLong: 1 | 7 | undefined = options.days;
      // @ts-expect-error not one of the choices
      if (options.viewer === "friends") return "Shared with your friends.";
      return `${options.viewer} ${forHowLong}`;
    },
  });
  httpCommand({
    ...share,
    options: { viewer: httpOption.string("Who can see it", viewers) },
    // @ts-expect-error not one of the choices
    run: ({ options }) => (options.viewer === "friends" ? "Friends" : "Nobody"),
  });

  viewer.default("public");
  // @ts-expect-error not one of the choices
  viewer.default("friends");

  // Other values stay possible if TypeScript can't know the choices, or there are none.
  const zones = ["Europe/Berlin", "UTC"].map((zone) => ({ name: zone, value: zone }));
  option.string("Time zone", { choices: zones }).default("Asia/Tokyo");
  option.string("What to search for", { maxLength: 100 }).default("anything");
  option.number("How many").default(1.5);
});

/** A command accepts options of any type, so an option inside one could turn into `any`. */
test("an option inside a command keeps its type", () => {
  const ban = { name: "ban", description: "Ban someone" };

  command({
    ...ban,
    options: {
      reason: option.string("Why", { maxLength: 100 }),
      days: option.integer("For how many days"),
      fine: option.number("How much they pay"),
    },
    run({ options }) {
      // @ts-expect-error it's a string
      const reason: number = options.reason;
      // @ts-expect-error it's a number
      const days: string = options.days;
      // @ts-expect-error it's a number
      const fine: string = options.fine;
      return `${reason} ${days} ${fine}`;
    },
  });
  httpCommand({
    ...ban,
    options: {
      reason: httpOption.string("Why", { maxLength: 100 }),
      days: httpOption.integer("For how many days"),
      fine: httpOption.number("How much they pay"),
    },
    run({ options }) {
      // @ts-expect-error it's a string
      const reason: number = options.reason;
      // @ts-expect-error it's a number
      const days: string = options.days;
      // @ts-expect-error it's a number
      const fine: string = options.fine;
      return `${reason} ${days} ${fine}`;
    },
  });
});

test("a cooldown has a duration, someone who waits and something to tell them", () => {
  const about = { name: "daily", description: "Get coins" };
  const daily = { ...about, run: () => "Coins!" };

  // @ts-expect-error not a duration
  command({ ...daily, cooldown: "24" });
  // @ts-expect-error Discord calls it a guild
  command({ ...daily, cooldown: { time: "24h", per: "server" } });
  // @ts-expect-error nothing is returned
  command({ ...daily, cooldown: { time: "24h", reply() {} } });
  // @ts-expect-error subcommands have their own
  command({ ...about, cooldown: "24h", commands: [command(daily)] });
});

/** Several overloads would put these errors on `command`, or not mention the mistake at all. */
test("a mistake in a command is an error in its own place", () => {
  const about = { name: "daily", description: "Get coins" };
  const claim = command({ ...about, run: () => "Coins!" });
  const httpClaim = httpCommand({ ...about, run: () => "Coins!" });

  command({
    name: "daily",
    // @ts-expect-error a typo
    descripton: "Get coins",
    description: "Get coins",
    run: ({ interaction }) => interaction.user.username,
  });
  httpCommand({
    name: "daily",
    // @ts-expect-error a typo
    descripton: "Get coins",
    description: "Get coins",
    run: ({ interaction }) => interaction.locale,
  });
  command({
    name: "coins",
    // @ts-expect-error a typo
    descripton: "Coins",
    description: "Coins",
    commands: [claim],
  });
  httpCommand({
    name: "coins",
    // @ts-expect-error a typo
    descripton: "Coins",
    description: "Coins",
    commands: [httpClaim],
  });

  // @ts-expect-error it does nothing
  expect(() => command(about)).toThrow("must define run");
  // @ts-expect-error it does nothing
  expect(() => httpCommand(about)).toThrow("must define run");
  // @ts-expect-error people can't use a command that has subcommands
  command({ ...about, commands: [claim], run: () => "Coins!" });
  // @ts-expect-error people can't use a command that has subcommands
  httpCommand({ ...about, commands: [httpClaim], run: () => "Coins!" });
});

test("pages know their items, and what to load them with", () => {
  interface Game {
    name: string;
    released?: string;
  }
  const load = async () => ({ items: [{ name: "Zelda" }], next: null });
  const list = pages({ id: "list", render: (games: Game[]) => games[0]!.name });
  const loaded = pages({
    id: "loaded",
    load,
    render: ([game], { page }) => `${page} ${game?.name}`,
  });
  const search = pages({
    id: "search",
    state: z.object({ name: z.string(), limit: z.number().default(10) }),
    load: ({ state, cursor }) => ({ items: [state.limit.toFixed(), cursor?.trim()] }),
    render: (items, { state }) => `${state.name}: ${items[0]?.length}`,
  });

  list([{ name: "Zelda" }], { shared: true });
  loaded({ shared: true });
  search({ name: "Zelda" }, { shared: true });
  defineModule({ components: [list, loaded, search] });

  // @ts-expect-error not a game
  list([{ title: "Zelda" }]);
  // @ts-expect-error there's no list to show
  list();
  // @ts-expect-error the schema needs a name
  search({ limit: 5 });
  // @ts-expect-error there's no state
  loaded({ name: "Zelda" });
  // @ts-expect-error `load` returned games without a price
  pages({ id: "price", load, render: (games) => games[0]!.price });
  // @ts-expect-error a list that's loaded is as long as the API says
  pages({ id: "size", size: 5, load, render: () => "" });
  // @ts-expect-error nothing is returned
  pages({ id: "nothing", load, render() {} });
  // @ts-expect-error the command decides who sees it
  pages({ id: "hidden", load, render: () => ephemeral("Zelda") });

  const releases = pages({ id: "releases", render: (dates: Date[]) => String(dates.length) });
  // @ts-expect-error a saved date would come back as text
  releases([new Date()]);
});

test("pages work the same over HTTP, with their own replies", () => {
  const list = httpPages({
    id: "list",
    size: 5,
    render: (names: string[], { env, page }) => ({ content: `${page}${names}${typeof env}` }),
  });
  const show = httpCommand({ name: "list", description: "List", run: () => list(["Zelda"]) });
  defineHttpModule({ commands: [show], components: [list] });

  // @ts-expect-error the command decides who sees it
  httpPages({ id: "hidden", render: () => httpEphemeral("Zelda") });
});

test("a modal takes its own runtime's fields, and a checkbox is never optional", () => {
  // @ts-expect-error Discord's payloads aren't Discord.js users
  modal({ id: "http", title: "HTTP", fields: { player: httpField.user("Who?") }, run() {} });
  // @ts-expect-error a checkbox always has a value
  expect(field.checkbox("I agree").optional).toBeUndefined();
});

test("a task is scheduled with a time and the state that its schema takes", () => {
  const remind = task({
    id: "remind",
    state: z.object({ user: z.string(), text: z.string().default("Time's up!") }),
    run: ({ client, state }) => client.users.send(state.user, state.text.trim()),
  });
  const daily = task({
    id: "daily",
    async run({ state }) {
      const nothing: undefined = state;
      await daily.schedule({ in: "1d", state: nothing });
    },
  });
  defineModule({ tasks: [remind, daily] });

  // Nothing here runs. `tsc` checks it.
  void (async () => {
    await remind.schedule({ in: "2h", state: { user: "2" } });
    const id: string = await daily.schedule({ at: new Date() });
    const cancelled: boolean = await daily.cancel(id);
    // @ts-expect-error the schema needs a user
    await remind.schedule({ in: "2h" });
    // @ts-expect-error there's no state
    await daily.schedule({ in: "2h", state: { user: "2" } });
    // @ts-expect-error it can't run at two times
    await daily.schedule({ in: "2h", at: new Date() });
    // @ts-expect-error it needs a time
    await daily.schedule({});
    return cancelled;
  });
  // @ts-expect-error there's nobody to send text to
  task({ id: "text", run: () => "Hello!" });
});

test("a task's state can say where a message is", () => {
  const close = task({
    id: "close",
    state: z.object({ channelId: z.string(), messageId: z.string() }),
    run: ({ bot, state }) => bot.edit(state, { content: "Closed.", components: [] }),
  });
  command({
    name: "poll",
    description: "Start a poll",
    async run({ send }) {
      const message = await send(ephemeral("Pizza?"));
      await close.schedule({ in: "1h", state: message });
      return message;
    },
  });
  const run = () => ({ channelId: "1", messageId: "2" });
  // @ts-expect-error that could be any message, not one that `send()` sent
  command({ name: "place", description: "Return a place", run });
  // @ts-expect-error `bot.send()` doesn't reply to the command
  command({ name: "news", description: "Send news", run: ({ bot }) => bot.send("1", "News!") });
});

test("over HTTP, a task's own handlers can schedule it", () => {
  const daily = httpTask({
    id: "daily",
    state: z.object({ channel: z.string() }),
    async run({ state }) {
      const id: string = await daily.schedule({ in: "1d", state });
      // @ts-expect-error the schema needs a channel
      void (() => daily.schedule({ in: "1d", state: { id } }));
    },
  });
  defineHttpModule({ tasks: [daily] });
  // @ts-expect-error a task for Discord.js needs its client
  defineHttpModule({ tasks: [task({ id: "client", run: ({ client }) => client.destroy() })] });
});

test("t() knows the keys and placeholders of TypeScript files", () => {
  const en = defineLocale({
    hello: "Hello, {name}!",
    shop: { bought: { one: "{count} {item}", other: "{count} {item}s" }, soldOut: "Sold out." },
    status: { open: "Open", other: "Unknown" },
  });
  const { t } = defineI18n({ fallback: "en-US", locales: { "en-US": en } });

  const text: string = t("de", "hello", { name: "Anna" });
  t(null, "shop.soldOut");
  t(undefined, "shop.bought", { count: 1, item: text });
  t("de", `status.${"open" as "open" | "other"}`);
  // Nothing here runs. `tsc` checks it.
  void (() => {
    // @ts-expect-error a typo in the key
    t("de", "helo");
    // @ts-expect-error a group isn't a text
    t("de", "shop");
    // @ts-expect-error a missing value
    t("de", "hello");
    // @ts-expect-error a typo in a value's name
    t("de", "hello", { nam: "Anna" });
    // @ts-expect-error plural forms are picked by a number
    t("de", "shop.bought", { count: "1", item: "apple" });
    // @ts-expect-error a text without placeholders
    t("de", "shop.soldOut", { count: 1 });
  });
});

test("t() knows the keys of JSON files", () => {
  // TypeScript only sees that the texts in a JSON file are strings.
  const json = { hello: "Hello, {name}!", apples: { one: "An apple", other: "{count} apples" } };
  const { t } = defineI18n({ fallback: "en-US", locales: { "en-US": json } });

  t("de", "hello", { name: "Anna" });
  t("de", "apples", { count: 2 });
  void (() => {
    // @ts-expect-error a typo in the key
    t("de", "helo");
    // @ts-expect-error a plural needs a count
    t("de", "apples");
  });
});

test("a translation has the same texts as the original", () => {
  const en = defineLocale({ hello: "Hello, {name}!", shop: { left: "{count} left" } });
  const shop = { left: "Noch {count}" } as const;

  defineLocale(en, { hello: "Hallo, {name}!", shop });
  // Languages can need plural forms where the original doesn't, and leave out a placeholder.
  defineLocale(en, { hello: "Hallo!", shop: { left: { one: "Noch eins", other: "{count}" } } });
  defineLocale(en, { hello: "Hallo!", shop, commands: { buy: { name: "kaufen" } } });
  // @ts-expect-error a missing text
  defineLocale(en, { shop });
  // @ts-expect-error a text that the original doesn't have
  defineLocale(en, { hello: "Hallo!", shop, helo: "Hallo!" });
  // @ts-expect-error a typo in a placeholder
  defineLocale(en, { hello: "Hallo, {nam}!", shop });
  // @ts-expect-error a plural without a count
  defineLocale(en, { hello: { one: "Hallo!", other: "Hallo, {name}!" }, shop });
  // @ts-expect-error a typo in a command's settings
  defineLocale(en, { hello: "Hallo!", shop, commands: { buy: { nam: "kaufen" } } });

  void (() => {
    // @ts-expect-error Discord calls it `de`
    defineI18n({ fallback: "en-US", locales: { "en-US": en, "de-DE": en } });
    // @ts-expect-error the fallback's file is missing
    defineI18n({ fallback: "en-US", locales: { de: en } });
  });
});
