import { expect, test } from "bun:test";
import { ApplicationCommandOptionType, InteractionType } from "discord-api-types/v10";
import { allow, command, deny, guard, option } from "../src/http.js";
import { Harmonia, command as gatewayCommand, option as gatewayOption } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { httpDiscord } from "./http-discord.js";

const { String: Text, Integer, User, Role, Channel, Attachment } = ApplicationCommandOptionType;
const { Mentionable, Subcommand, SubcommandGroup } = ApplicationCommandOptionType;

type Bot = ReturnType<typeof httpDiscord>;

/** Runs a slash command with options in Discord's format, and returns the reply's text. */
async function run(bot: Bot, name: string, options?: object[], resolved?: object) {
  const user = { id: "owner" };
  const sent = await bot.send({ type: 2, user, data: { type: 1, name, options, resolved } });
  return sent.data.content;
}

/** Types into an option, and returns the suggestions. */
async function type(bot: Bot, name: string, options: object[]) {
  const data = { type: 1, name, options };
  const sent = await bot.send({ type: InteractionType.ApplicationCommandAutocomplete, data });
  return sent.data.choices;
}

test("options arrive by key, with defaults and renamed options filled in", async () => {
  const search = command({
    name: "search",
    description: "Search the docs",
    options: {
      query: option.string("What to search for"),
      limit: option.integer("How many results").default(5),
      caseNumber: option.integer("Only this case", { name: "case-number" }).optional(),
    },
    run: ({ options }) => JSON.stringify(options),
  });
  const bot = httpDiscord({ commands: [search] });
  const query = { type: Text, name: "query", value: "guards" };
  const caseNumber = { type: Integer, name: "case-number", value: 7 };

  expect(await run(bot, "search", [query])).toBe('{"query":"guards","limit":5}');
  expect(await run(bot, "search", [caseNumber, query])).toBe(
    '{"query":"guards","limit":5,"caseNumber":7}',
  );
});

test("users, roles, channels and files arrive as Discord's payloads", async () => {
  const share = command({
    name: "share",
    description: "Share a file",
    options: {
      from: option.user("Who it's from"),
      team: option.role("Who it's for"),
      where: option.channel("Where to post it"),
      ping: option.mentionable("Who to notify"),
      file: option.attachment("The file"),
    },
    run({ options: { from, team, where, ping, file } }) {
      const notified = "username" in ping ? ping.username : ping.name;
      return [from.username, team.name, where.name, notified, file.filename].join(", ");
    },
  });
  const errors: string[] = [];
  const bot = httpDiscord({
    commands: [share],
    onError: ({ error }) => errors.push(error.message),
  });
  const options = [
    { type: User, name: "from", value: "1" },
    { type: Role, name: "team", value: "2" },
    { type: Channel, name: "where", value: "3" },
    { type: Mentionable, name: "ping", value: "2" },
    { type: Attachment, name: "file", value: "4" },
  ];
  const resolved = {
    users: { 1: { id: "1", username: "ada" } },
    roles: { 2: { id: "2", name: "Design" } },
    channels: { 3: { id: "3", name: "general" } },
    attachments: { 4: { id: "4", filename: "plan.pdf" } },
  };

  expect(await run(bot, "share", options, resolved)).toBe("ada, Design, general, Design, plan.pdf");
  await run(bot, "share", options, { ...resolved, roles: {} });
  expect(errors).toEqual(["Discord did not resolve team 2"]);
});

const add = command({
  name: "add",
  description: "Add a note",
  options: { title: option.string("Its title") },
  autocomplete: { title: ({ value }) => [{ name: `New: ${value}`, value }] },
  run: ({ options }) => `Added ${options.title}`,
});
const remove = command({
  name: "remove",
  description: "Remove a note",
  options: { title: option.string("Its title") },
  autocomplete: { title: ({ value }) => [{ name: `Old: ${value}`, value }] },
  guards: [() => deny("Only editors can remove notes.")],
  run: () => "Removed",
});
const list = command({ name: "list", description: "List the notes", run: () => "No notes" });
const notes = command({
  name: "notes",
  description: "Read and write notes",
  commands: [list],
  groups: [command.group({ name: "edit", description: "Change notes", commands: [add, remove] })],
});

function edit(name: string, title: string, focused?: boolean) {
  const options = [{ type: Text, name: "title", value: title, focused }];
  return [{ type: SubcommandGroup, name: "edit", options: [{ type: Subcommand, name, options }] }];
}

test("each subcommand has its own options, guards and suggestions", async () => {
  const bot = httpDiscord({ commands: [notes] });

  expect(await run(bot, "notes", [{ type: Subcommand, name: "list" }])).toBe("No notes");
  expect(await run(bot, "notes", edit("add", "Rules"))).toBe("Added Rules");
  expect(await run(bot, "notes", edit("remove", "Rules"))).toBe("Only editors can remove notes.");
  expect(await type(bot, "notes", edit("add", "Ru", true))).toEqual([
    { name: "New: Ru", value: "Ru" },
  ]);
  expect(await type(bot, "notes", edit("remove", "Ru", true))).toEqual([
    { name: "Old: Ru", value: "Ru" },
  ]);
});

test("a subcommand that isn't in the app is unavailable, and errors name the full command", async () => {
  const errors: string[] = [];
  const broken = command({
    name: "sync",
    description: "Sync the notes",
    run() {
      throw new Error("Offline");
    },
  });
  const bot = httpDiscord({
    commands: [command({ name: "notes", description: "Notes", commands: [broken] })],
    onError: ({ command, error }) => errors.push(`${command}: ${error.message}`),
  });

  expect(await run(bot, "notes", [{ type: Subcommand, name: "gone" }])).toContain("unavailable");
  await run(bot, "notes", [{ type: Subcommand, name: "sync" }]);
  expect(errors).toEqual(["notes sync: Offline"]);
});

test("suggestions get what was typed as text, and the other options as their own types", async () => {
  const seen: unknown[] = [];
  const book = command({
    name: "book",
    description: "Book a table",
    options: {
      guests: option.integer("How many people"),
      hour: option.integer("What time", { name: "time" }),
      host: option.user("Who's hosting").optional(),
    },
    autocomplete: {
      hour({ value, options }) {
        seen.push(value, options);
        return Array.from({ length: 30 }, (_, hour) => ({ name: `${hour}:00`, value: hour }));
      },
    },
    run: () => "Booked",
  });
  const bot = httpDiscord({ commands: [book] });
  const guests = { type: Integer, name: "guests", value: "4" };
  const host = { type: User, name: "host", value: "1" };
  const time = (value: string) => ({ type: Integer, name: "time", value, focused: true });

  expect(await type(bot, "book", [guests, host, time("1")])).toHaveLength(25);
  await type(bot, "book", [time("")]);
  expect(seen).toEqual(["1", { guests: 4, host: "1", hour: 1 }, "", {}]);
});

test("a failed suggestion is reported and shows nothing", async () => {
  const errors: string[] = [];
  const search = command({
    name: "search",
    description: "Search the docs",
    options: { query: option.string("What to search for"), tag: option.string("A tag") },
    autocomplete: {
      query() {
        throw new Error("Index offline");
      },
    },
    run: () => "Found it",
  });
  const bot = httpDiscord({
    commands: [search],
    onError: ({ command, error }) => errors.push(`${command}: ${error.message}`),
  });

  expect(
    await type(bot, "search", [{ type: Text, name: "query", value: "g", focused: true }]),
  ).toEqual([]);
  expect(
    await type(bot, "search", [{ type: Text, name: "tag", value: "g", focused: true }]),
  ).toEqual([]);
  expect(errors).toEqual(["search: Index offline"]);
});

test("publishes the same command as the Gateway", () => {
  const config = { name: "remind", description: "Set a reminder" };
  const http = command({
    ...config,
    options: {
      when: option.integer("In how many minutes", { minValue: 1, maxValue: 60 }),
      what: option.string("What about", { name: "text", maxLength: 100 }).optional(),
    },
    autocomplete: { when: () => [{ name: "Soon", value: 5 }] },
    run: () => "Set",
  });
  const gateway = gatewayCommand({
    ...config,
    options: {
      when: gatewayOption.integer("In how many minutes", { minValue: 1, maxValue: 60 }),
      what: gatewayOption.string("What about", { name: "text", maxLength: 100 }).optional(),
    },
    autocomplete: { when: () => [{ name: "Soon", value: 5 }] },
    run: () => "Set",
  });
  const app = new Harmonia({ state: createMemoryStore(), modules: [{ commands: [gateway] }] });

  expect(httpDiscord({ commands: [http] }).app.commandData()).toEqual(app.commandData());
});

test("rejects commands that Discord would refuse", () => {
  const settings = { name: "notes", description: "Notes" };
  expect(() => command({ ...settings, commands: [] })).toThrow("must define run");

  const personal = command({ ...settings, install: "user", run: () => "" });
  const nested = command({ ...settings, commands: [personal] });
  expect(() => httpDiscord({ commands: [nested] }).app.commandData()).toThrow("root command");
});

test("types options in run, guards and autocomplete", () => {
  const hasOptions = guard.slash(({ options }) => allow({ count: Object.keys(options).length }));
  command({
    name: "typed",
    description: "Typed",
    options: {
      city: option.string("City"),
      days: option.integer("Days").optional(),
      guide: option.user("Guide").optional(),
    },
    guards: [hasOptions, ({ options }) => allow({ shout: options.city.toUpperCase() })],
    autocomplete: {
      city: ({ value, options }) => {
        const typed: string = value;
        const days: number | undefined = options.days;
        const guide: string | undefined = options.guide;
        return [{ name: `${typed} ${days} ${guide}`, value: typed }];
      },
      days: async () => [{ name: "One", value: 1 }],
    },
    run({ options, count, shout }) {
      const city: string = options.city;
      const days: number | undefined = options.days;
      const guide: string | undefined = options.guide?.username;
      // @ts-expect-error there is no such option
      const missing = options.country;
      return `${city} ${days} ${guide} ${count} ${shout} ${missing}`;
    },
  });

  const trip = {
    name: "trip",
    description: "Plan a trip",
    options: { city: option.string("City"), days: option.integer("Days") },
    run: () => "Planned",
  };
  // @ts-expect-error a number option suggests numbers
  command({ ...trip, autocomplete: { days: () => [{ name: "One", value: "1" }] } });
  // @ts-expect-error there is no such option
  command({ ...trip, autocomplete: { town: () => [] } });
});
