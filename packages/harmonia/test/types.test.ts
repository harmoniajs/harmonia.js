import { expect, test } from "bun:test";

import {
  channelSelect,
  command,
  field,
  mentionableSelect,
  messageCommand,
  modal,
  option,
  roleSelect,
  stringSelect,
  userSelect,
} from "../src/index.js";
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
  },
  run({ fields }) {
    const title: string = fields.title;
    const notes: string | undefined = fields.notes;
    return notes ?? title;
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
