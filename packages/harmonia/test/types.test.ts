import { expect, test } from "bun:test";
import type { Attachment, User } from "discord.js";
import {
  button,
  channelSelect,
  command,
  field,
  guard,
  mentionableSelect,
  messageCommand,
  modal,
  option,
  roleSelect,
  stringSelect,
  userCommand,
  userSelect,
} from "../src/index.js";
import { field as httpField } from "../src/http.js";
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
  async run({ make, open }) {
    await make(users, {});
    await make(roles, {});
    await make(channels, {});
    await make(mentionables, {});
    await make(choices, { options: [{ label: "One", value: "one" }] });
    return open(form, {});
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
  // @ts-expect-error one branch returns nothing
  command({
    name,
    description,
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

test("a modal takes its own runtime's fields, and a checkbox is never optional", () => {
  // @ts-expect-error Discord's payloads aren't Discord.js users
  modal({ id: "http", title: "HTTP", fields: { player: httpField.user("Who?") }, run() {} });
  // @ts-expect-error a checkbox always has a value
  expect(field.checkbox("I agree").optional).toBeUndefined();
});
