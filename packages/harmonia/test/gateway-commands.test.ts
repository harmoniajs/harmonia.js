import { expect, test } from "bun:test";
import {
  command,
  messageCommand,
  option,
  userCommand,
  type AnyCommandDefinition,
} from "../src/index.js";
import {
  deferred,
  deferredPrivately,
  edited,
  gatewayDiscord,
  replied,
  repliedPrivately,
  user,
} from "./gateway-discord.js";

const botWith = (...commands: AnyCommandDefinition[]) =>
  gatewayDiscord({ modules: [{ commands }] });

test("slash, user and message commands can share a name", async () => {
  const bot = await botWith(
    command({ name: "quote", description: "Quote", run: () => "A random quote" }),
    userCommand({ name: "quote", run: ({ target }) => `A quote about ${target.username}` }),
    messageCommand({ name: "quote", run: ({ target }) => `> ${target.content}` }),
  );

  expect(await bot.command("quote")).toMatchObject([replied("A random quote")]);
  expect(await bot.userCommand("quote", "7")).toMatchObject([replied("A quote about u7")]);
  expect(await bot.messageCommand("quote", "hello")).toMatchObject([replied("> hello")]);
});

test("user and message commands can defer and reply privately", async () => {
  const bot = await botWith(
    userCommand({ name: "History", defer: true, ephemeral: true, run: () => "No warnings" }),
    messageCommand({ name: "Report", ephemeral: true, run: () => "Reported" }),
  );

  expect(await bot.userCommand("History", "7")).toMatchObject([
    deferredPrivately,
    edited("No warnings"),
  ]);
  expect(await bot.messageCommand("Report")).toMatchObject([repliedPrivately("Reported")]);
});

test("subcommands and grouped subcommands run their own handlers and settings", async () => {
  const notes = command({
    name: "notes",
    description: "Notes",
    commands: [
      command({ name: "add", description: "Add your own", run: () => "Added to yours" }),
      command({ name: "list", description: "List", ephemeral: true, run: () => "No notes" }),
    ],
    groups: [
      command.group({
        name: "team",
        description: "The team's notes",
        commands: [
          command({ name: "add", description: "Add", defer: true, run: () => "Added to the team" }),
        ],
      }),
    ],
  });
  const bot = await botWith(notes);
  const add = { type: 1, name: "add" };

  expect(await bot.command("notes", { options: [add] })).toMatchObject([replied("Added to yours")]);
  expect(await bot.command("notes", { options: [{ type: 1, name: "list" }] })).toMatchObject([
    repliedPrivately("No notes"),
  ]);
  expect(
    await bot.command("notes", { options: [{ type: 2, name: "team", options: [add] }] }),
  ).toMatchObject([deferred, edited("Added to the team")]);
});

test("options arrive under their keys, with defaults for the ones skipped", async () => {
  const search = command({
    name: "search",
    description: "Search orders",
    options: {
      customerId: option.string("Customer", { name: "customer-id" }),
      limit: option.integer("Most results").default(10),
      open: option.boolean("Only open orders").default(true),
      note: option.string("Note").optional(),
      seller: option.user("Seller").optional(),
    },
    run: ({ options }) => JSON.stringify({ ...options, seller: options.seller?.username }),
  });
  const bot = await botWith(search);
  const customer = { type: 3, name: "customer-id", value: "c1" };

  expect(await bot.command("search", { options: [customer] })).toMatchObject([
    replied('{"customerId":"c1","limit":10,"open":true}'),
  ]);
  const filled = await bot.command("search", {
    options: [
      customer,
      { type: 4, name: "limit", value: 0 },
      { type: 5, name: "open", value: false },
      { type: 3, name: "note", value: "late" },
      { type: 6, name: "seller", value: "7" },
    ],
    resolved: { users: { "7": user("7") } },
  });
  expect(filled).toMatchObject([
    replied('{"customerId":"c1","limit":0,"open":false,"note":"late","seller":"u7"}'),
  ]);
});

test("a missing required option is handled as an error", async () => {
  const bot = await botWith(
    command({
      name: "search",
      description: "Search orders",
      options: { query: option.string("Query") },
      run: ({ options }) => options.query,
    }),
  );

  expect(await bot.command("search")).toMatchObject([repliedPrivately("Something went wrong.")]);
});
