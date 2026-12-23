import { expect, test } from "bun:test";
import {
  ChannelType,
  ComponentType,
  TextInputStyle,
  type APIComponentInLabel,
} from "discord-api-types/v10";
import type { FieldDescriptor } from "../src/field-descriptor.js";
import * as http from "../src/http.js";
import { field, modal } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { gatewayDiscord, member, user } from "./gateway-discord.js";
import { httpDiscord } from "./http-discord.js";
import type { Submission } from "./modal-submission.js";

const {
  ChannelSelect,
  Checkbox,
  CheckboxGroup,
  ColorPicker,
  FileUpload,
  MentionableSelect,
  RadioGroup,
  RoleSelect,
  StringSelect,
  TextInput,
  UserSelect,
} = ComponentType;

const role = (id: string) => ({ id, name: `role${id}`, permissions: "0", position: 1, color: 0 });
const resolved = {
  users: { "21": user("21"), "22": user("22") },
  members: { "21": member },
  roles: { "31": role("31"), "32": role("32") },
  channels: {
    "41": { id: "41", type: ChannelType.GuildText, name: "general", permissions: "0" },
    "42": { id: "42", type: ChannelType.GuildVoice, name: "Voice", permissions: "0" },
  },
  attachments: {
    "51": { id: "51", filename: "a.png", size: 1, url: "", proxy_url: "" },
    "52": { id: "52", filename: "b.png", size: 1, url: "", proxy_url: "" },
  },
};

type Fields = Record<string, FieldDescriptor<any, any>>;
type Submit = (
  fields: Fields,
  answers: Submission,
  resolved?: object,
) => Promise<{ fields?: Record<string, any>; error?: string }>;

const gateway: Submit = async (fields, answers, resolved) => {
  let received;
  const form = modal({
    id: "form",
    title: "Form",
    fields,
    run: (context) => void (received = context.fields),
  });
  const bot = await gatewayDiscord({ modules: [{ components: [form] }] });
  const { custom_id } = await form.open({ shared: true });
  await bot.submit(custom_id, answers, { guild: true, resolved });
  return { fields: received, error: bot.logged[0]?.error.message };
};

const overHttp: Submit = async (fields, answers, resolved) => {
  let received;
  let error;
  const form = http.modal({
    id: "form",
    title: "Form",
    fields,
    run: (context) => void (received = context.fields),
  });
  const bot = httpDiscord({
    state: createMemoryStore(),
    components: [form],
    commands: [http.command({ name: "open", description: "Open", run: ({ open }) => open(form) })],
    onError: (context) => void (error = context.error.message),
  });
  const { data } = await bot.command("open");
  await bot.submit(data.custom_id, answers, resolved);
  return { fields: received, error };
};

const runtimes: [string, Submit][] = [
  ["the Gateway", gateway],
  ["HTTP", overHttp],
];

test("each field opens as Discord's component in a label, below the modal's content", async () => {
  const form = modal({
    id: "form",
    title: "Form",
    content: "Read the **rules** first.",
    fields: {
      name: field.text("Name", { description: "In game", customId: "ign", maxLength: 16 }),
      story: field.paragraph("Story", { placeholder: "It began...", value: "Hi" }).optional(),
      reason: field.select("Why?", {
        placeholder: "Pick one",
        options: ["Spam", { label: "Cheating", value: "cheat", emoji: "🎲", default: true }],
      }),
      tags: field.multiselect("Tags", { options: ["a", "b", "c"], min: 2 }),
      size: field.radio("Size", { options: ["S", { label: "Large", value: "L" }] }),
      extras: field.checkboxes("Extras", { options: ["Cheese", "Olives"], max: 1 }).optional(),
      agreed: field.checkbox("I agree", { default: true }),
      user: field.user("User", { placeholder: "Someone" }),
      users: field.users("Users"),
      roles: field.roles("Roles", { min: 2, max: 3 }),
      channel: field.channel("Channel", { channelTypes: [ChannelType.GuildText] }),
      ping: field.mentionable("Ping"),
      logo: field.file("Logo", { fileTypes: ["image"] }),
      proof: field.files("Proof"),
      accent: field.color("Accent", { default: 0x5865f2 }),
    },
    run: () => "ok",
  });
  await gatewayDiscord({ modules: [{ components: [form] }] });

  const { title, components } = await form.open({ shared: true });

  const label = (label: string, component: APIComponentInLabel, description?: string) => ({
    type: ComponentType.Label as const,
    label,
    description,
    component,
  });
  const required = true;
  expect(title).toBe("Form");
  expect(components).toEqual([
    { type: ComponentType.TextDisplay, content: "Read the **rules** first." },
    label(
      "Name",
      {
        type: TextInput,
        style: TextInputStyle.Short,
        custom_id: "ign",
        max_length: 16,
        required,
      },
      "In game",
    ),
    label("Story", {
      type: TextInput,
      style: TextInputStyle.Paragraph,
      custom_id: "story",
      placeholder: "It began...",
      value: "Hi",
      required: false,
    }),
    label("Why?", {
      type: StringSelect,
      custom_id: "reason",
      placeholder: "Pick one",
      options: [
        { label: "Spam", value: "Spam" },
        { label: "Cheating", value: "cheat", emoji: { name: "🎲" }, default: true },
      ],
      required,
    }),
    label("Tags", {
      type: StringSelect,
      custom_id: "tags",
      options: ["a", "b", "c"].map((value) => ({ label: value, value })),
      min_values: 2,
      max_values: 3,
      required,
    }),
    label("Size", {
      type: RadioGroup,
      custom_id: "size",
      options: [
        { label: "S", value: "S" },
        { label: "Large", value: "L" },
      ],
      required,
    }),
    label("Extras", {
      type: CheckboxGroup,
      custom_id: "extras",
      options: ["Cheese", "Olives"].map((value) => ({ label: value, value })),
      max_values: 1,
      required: false,
    }),
    label("I agree", { type: Checkbox, custom_id: "agreed", default: true }),
    label("User", { type: UserSelect, custom_id: "user", placeholder: "Someone", required }),
    label("Users", { type: UserSelect, custom_id: "users", max_values: 25, required }),
    label("Roles", {
      type: RoleSelect,
      custom_id: "roles",
      min_values: 2,
      max_values: 3,
      required,
    }),
    label("Channel", {
      type: ChannelSelect,
      custom_id: "channel",
      channel_types: [ChannelType.GuildText],
      required,
    }),
    label("Ping", { type: MentionableSelect, custom_id: "ping", required }),
    label("Logo", { type: FileUpload, custom_id: "logo", file_types: ["image"], required }),
    label("Proof", { type: FileUpload, custom_id: "proof", max_values: 10, required }),
    label("Accent", { type: ColorPicker, custom_id: "accent", default: 0x5865f2, required }),
  ]);
});

test.each(runtimes)("values arrive as they were picked on %s", async (_, submit) => {
  const { fields } = await submit(
    {
      name: field.text("Name"),
      reason: field.select("Why?", { options: ["Spam", "Cheating"] }),
      tags: field.multiselect("Tags", { options: ["a", "b", "c"] }),
      size: field.radio("Size", { options: ["S", "L"] }).optional(),
      extras: field.checkboxes("Extras", { options: ["Cheese", "Olives"] }),
      agreed: field.checkbox("I agree"),
      accent: field.color("Accent").optional(),
    },
    {
      name: "Ada",
      reason: { type: StringSelect, values: ["Spam"] },
      tags: { type: StringSelect, values: ["b", "a"] },
      size: { type: RadioGroup, value: "S" },
      extras: { type: CheckboxGroup, values: ["Olives"] },
      agreed: { type: Checkbox, value: false },
      accent: { type: ColorPicker, value: 0 },
    },
  );

  expect(fields).toEqual({
    name: "Ada",
    reason: "Spam",
    tags: ["b", "a"],
    size: "S",
    extras: ["Olives"],
    agreed: false,
    accent: 0,
  });
});

const picks = {
  user: field.user("User"),
  users: field.users("Users"),
  role: field.role("Role"),
  roles: field.roles("Roles"),
  channel: field.channel("Channel"),
  channels: field.channels("Channels"),
  mentionable: field.mentionable("Mentionable"),
  mentionables: field.mentionables("Mentionables"),
  file: field.file("File"),
  files: field.files("Files"),
};
const picked = {
  user: { type: UserSelect, values: ["21"] },
  users: { type: UserSelect, values: ["22", "21"] },
  role: { type: RoleSelect, values: ["31"] },
  roles: { type: RoleSelect, values: ["32", "31"] },
  channel: { type: ChannelSelect, values: ["41"] },
  channels: { type: ChannelSelect, values: ["42", "41"] },
  mentionable: { type: MentionableSelect, values: ["21"] },
  mentionables: { type: MentionableSelect, values: ["31", "22"] },
  file: { type: FileUpload, values: ["51"] },
  files: { type: FileUpload, values: ["52", "51"] },
};

test("picks arrive as Discord.js structures on the Gateway, in the order picked", async () => {
  const { fields } = await gateway(picks, picked, resolved);

  const structures = Object.entries(fields ?? {}).map(([key, value]) => [
    key,
    [value].flat().map(({ constructor, id }) => `${constructor.name} ${id}`),
  ]);
  expect(Object.fromEntries(structures)).toEqual({
    user: ["User 21"],
    users: ["User 22", "User 21"],
    role: ["Role 31"],
    roles: ["Role 32", "Role 31"],
    channel: ["TextChannel 41"],
    channels: ["VoiceChannel 42", "TextChannel 41"],
    mentionable: ["GuildMember 21"],
    mentionables: ["Role 31", "User 22"],
    file: ["Attachment 51"],
    files: ["Attachment 52", "Attachment 51"],
  });
});

test("picks arrive as Discord's payloads over HTTP, in the order picked", async () => {
  const { fields } = await overHttp(picks, picked, resolved);

  const { users, roles, channels, attachments } = resolved;
  expect(fields).toEqual({
    user: users[21],
    users: [users[22], users[21]],
    role: roles[31],
    roles: [roles[32], roles[31]],
    channel: channels[41],
    channels: [channels[42], channels[41]],
    mentionable: users[21],
    mentionables: [roles[31], users[22]],
    file: attachments[51],
    files: [attachments[52], attachments[51]],
  });
});

test.each(runtimes)("an empty optional field is undefined on %s", async (_, submit) => {
  const { fields } = await submit(
    {
      name: field.text("Name").optional(),
      size: field.radio("Size", { options: ["S", "L"] }).optional(),
      users: field.users("Users").optional(),
      file: field.file("File").optional(),
      accent: field.color("Accent").optional(),
      added: field.text("Added while the modal was open").optional(),
    },
    {
      name: "",
      size: { type: RadioGroup, value: null },
      users: { type: UserSelect, values: [] },
      file: { type: FileUpload, values: [] },
      accent: { type: ColorPicker, value: null },
    },
  );

  expect(fields).toStrictEqual({
    name: undefined,
    size: undefined,
    users: undefined,
    file: undefined,
    accent: undefined,
    added: undefined,
  });
});

test.each(runtimes)(
  "a field that changed while the modal was open fails on %s",
  async (_, submit) => {
    const missing = 'Discord did not send the "player" field';
    const fields = { player: field.user("Who?") };

    expect(await submit(fields, {})).toEqual({ fields: undefined, error: missing });
    expect(await submit(fields, { player: "Ada" })).toEqual({ fields: undefined, error: missing });
    expect(await submit(fields, { player: picked.user })).toEqual({
      fields: undefined,
      error: "Discord did not resolve user 21",
    });
  },
);
