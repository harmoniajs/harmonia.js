import { expect, test } from "bun:test";
import * as http from "../src/http.js";
import {
  Harmonia,
  command,
  messageCommand,
  option,
  userCommand,
  type AnyCommandDefinition,
} from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

const run = () => "unused";

/** What Discord receives for the commands. */
function published(...commands: AnyCommandDefinition[]) {
  const app = new Harmonia({ modules: [{ commands }], state: createMemoryStore() });
  return JSON.parse(JSON.stringify(app.commandData()));
}

test("permissions and nsfw are set on any kind of command", () => {
  const staff = { permissions: ["BanMembers", "ManageMessages"], nsfw: true, run } as const;
  const settings = { default_member_permissions: "8196", nsfw: true };

  expect(
    published(
      command({ name: "ban", description: "Ban someone", ...staff }),
      userCommand({ name: "Ban", ...staff }),
      messageCommand({ name: "Report", ...staff }),
    ),
  ).toEqual([
    { type: 1, name: "ban", description: "Ban someone", options: [], ...settings },
    { type: 2, name: "Ban", ...settings },
    { type: 3, name: "Report", ...settings },
  ]);
});

test("a permission past 32 bits is kept, and an empty list is for admins", () => {
  const [timeout, stop] = published(
    userCommand({ name: "Time out", permissions: ["ModerateMembers"], run }),
    userCommand({ name: "Stop", permissions: [], run }),
  );

  expect(timeout.default_member_permissions).toBe("1099511627776");
  expect(stop.default_member_permissions).toBe("0");
});

test("install and contexts say where a command shows up", () => {
  expect(
    published(
      userCommand({ name: "Anywhere", install: "user", run }),
      userCommand({ name: "Both", install: ["guild", "user"], contexts: ["guild", "botDM"], run }),
      userCommand({ name: "Servers", contexts: ["guild"], run }),
    ),
  ).toEqual([
    { type: 2, name: "Anywhere", integration_types: [1], contexts: [0, 1, 2] },
    { type: 2, name: "Both", integration_types: [0, 1], contexts: [0, 1] },
    { type: 2, name: "Servers", contexts: [0] },
  ]);
});

test("an app's install and contexts are for commands that don't set their own", () => {
  const commands = [
    userCommand({ name: "Neither", run }),
    userCommand({ name: "Servers", contexts: ["guild"], run }),
    userCommand({ name: "Server app", install: "guild", run }),
  ];
  const settings = { modules: [{ commands }], state: createMemoryStore() };

  expect(new Harmonia({ ...settings, install: "user" }).commandData()).toEqual([
    { type: 2, name: "Neither", integration_types: [1], contexts: [0, 1, 2] },
    { type: 2, name: "Servers", integration_types: [1], contexts: [0] },
    { type: 2, name: "Server app", integration_types: [0] },
  ]);
  expect(new Harmonia({ ...settings, contexts: ["guild", "botDM"] }).commandData()).toEqual([
    { type: 2, name: "Neither", contexts: [0, 1] },
    { type: 2, name: "Servers", contexts: [0] },
    { type: 2, name: "Server app", integration_types: [0], contexts: [0, 1] },
  ]);
});

test("a command, its options and its choices are translated", () => {
  const share = command({
    name: "share",
    description: "Share a file",
    options: {
      file: option.attachment("The file"),
      viewer: option
        .string("Who can see it", {
          name: "visible-to",
          choices: [
            { name: "Only me", value: "private" },
            { name: "Everyone", value: "public" },
          ],
        })
        .default("private"),
      days: option.integer("For how long", { choices: [{ name: "One day", value: 1 }] }),
    },
    translations: {
      de: {
        name: "teilen",
        description: "Eine Datei teilen",
        options: {
          viewer: {
            name: "sichtbar-für",
            description: "Wer sie sehen kann",
            choices: { private: "Nur ich", public: "Alle" },
          },
          days: { choices: { 1: "Ein Tag" } },
        },
      },
      fr: { name: "partager", options: { viewer: { choices: { public: "Tout le monde" } } } },
    },
    run,
  });

  expect(published(share)).toEqual([
    {
      type: 1,
      name: "share",
      name_localizations: { de: "teilen", fr: "partager" },
      description: "Share a file",
      description_localizations: { de: "Eine Datei teilen" },
      options: [
        { type: 11, name: "file", description: "The file", required: true },
        {
          type: 3,
          name: "visible-to",
          name_localizations: { de: "sichtbar-für" },
          description: "Who can see it",
          description_localizations: { de: "Wer sie sehen kann" },
          required: false,
          choices: [
            { name: "Only me", name_localizations: { de: "Nur ich" }, value: "private" },
            {
              name: "Everyone",
              name_localizations: { de: "Alle", fr: "Tout le monde" },
              value: "public",
            },
          ],
        },
        {
          type: 4,
          name: "days",
          description: "For how long",
          required: true,
          choices: [{ name: "One day", name_localizations: { de: "Ein Tag" }, value: 1 }],
        },
      ],
    },
  ]);
});

test("subcommands, groups and Apps menu commands have their own translations", () => {
  const add = command({
    name: "add",
    description: "Add a note",
    options: { text: option.string("What it says") },
    translations: { de: { name: "neu", options: { text: { description: "Der Text" } } } },
    run,
  });
  const notes = command({
    name: "notes",
    description: "Read and write notes",
    translations: { de: { name: "notizen" } },
    groups: [
      command.group({
        name: "admin",
        description: "Change the notes",
        translations: { de: { description: "Notizen ändern" } },
        commands: [add],
      }),
    ],
  });
  const quote = messageCommand({ name: "Quote", translations: { de: { name: "Zitieren" } }, run });

  expect(published(notes, quote)).toMatchObject([
    {
      name_localizations: { de: "notizen" },
      options: [
        {
          name: "admin",
          description_localizations: { de: "Notizen ändern" },
          options: [
            {
              name: "add",
              name_localizations: { de: "neu" },
              options: [{ name: "text", description_localizations: { de: "Der Text" } }],
            },
          ],
        },
      ],
    },
    { name: "Quote", name_localizations: { de: "Zitieren" } },
  ]);
});

test("a subcommand can't have its own permissions", () => {
  const purge = command({
    name: "purge",
    description: "Delete every note",
    permissions: ["Administrator"],
    run,
  });
  const notes = command({ name: "notes", description: "Notes", commands: [purge] });

  expect(() => published(notes)).toThrow(
    "Subcommand notes purge can't set `permissions`, only its root command can",
  );
});

test("commands over HTTP take the same settings", () => {
  const ban = {
    name: "ban",
    description: "Ban someone",
    permissions: ["BanMembers"],
    run,
  } as const;
  const report = { name: "Report", nsfw: true, translations: { de: { name: "Melden" } }, run };
  const translations = {
    de: { name: "bannen", options: { user: { name: "person" } } },
  };
  const app = http.createHandler({
    publicKey: "",
    commands: [
      http.command({ ...ban, options: { user: http.option.user("Who") }, translations }),
      http.messageCommand(report),
    ],
  });

  expect(JSON.parse(JSON.stringify(app.commandData()))).toEqual(
    published(
      command({ ...ban, options: { user: option.user("Who") }, translations }),
      messageCommand(report),
    ),
  );
});
