import { describe, expect, test } from "bun:test";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import { defineI18n, defineLocale, type LocaleTexts } from "../src/i18n.js";
import * as gateway from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot } from "../src/testing.js";
import { errorLog } from "./error-log.js";

const en = defineLocale({
  greeting: "Hello, {name}!",
  shop: {
    soldOut: "Sold out.",
    bought: { one: "You bought {count} {item}.", other: "You bought {count} {item}s." },
  },
  reasons: { spam: "Spam", other: "Something else" },
});

const de = defineLocale(en, {
  greeting: "Hallo, {name}!",
  shop: {
    soldOut: "Ausverkauft.",
    bought: { one: "Du hast {count} {item} gekauft.", other: "Du hast {count}x {item} gekauft." },
  },
  reasons: { spam: "Spam", other: "Etwas anderes" },
});

const { t } = defineI18n({ fallback: "en-US", locales: { "en-US": en, de } });

/** What `defineI18n()` says about a German file, without the types that would find it first. */
const define = (texts: object) => () =>
  defineI18n({ fallback: "en-US", locales: { "en-US": en, de: texts as LocaleTexts } });

describe("t()", () => {
  test("finds a text in someone's language", () => {
    expect(t("de", "greeting", { name: "Anna" })).toBe("Hallo, Anna!");
    expect(t("en-US", "shop.soldOut")).toBe("Sold out.");
  });

  test("uses the fallback for a language or text that isn't there", () => {
    const { t } = defineI18n({
      fallback: "en-US",
      locales: { "en-US": en, de: { shop: { soldOut: "Ausverkauft." } } },
    });

    expect(t("de", "shop.soldOut")).toBe("Ausverkauft.");
    expect(t("de", "greeting", { name: "Anna" })).toBe("Hello, Anna!");
    for (const locale of ["fr", null, undefined])
      expect(t(locale, "shop.soldOut")).toBe("Sold out.");
  });

  test("falls back to the same languages as Discord", () => {
    const texts = (from: string) => ({ from });
    const { t } = defineI18n({
      fallback: "de",
      locales: { de: texts("de"), "en-GB": texts("en-GB"), "es-ES": texts("es-ES") },
    });

    expect(t("en-US", "from")).toBe("en-GB");
    expect(t("es-419", "from")).toBe("es-ES");
    expect(t("pt-BR", "from")).toBe("de");
  });

  test("picks the plural form that the text's language uses", () => {
    const apples = { other: "{count} apples", one: "{count} apple" };
    const { t } = defineI18n({
      fallback: "en-US",
      locales: {
        "en-US": { apples },
        ja: { apples: "リンゴ{count}個" },
        pl: { apples: { one: "{count} jabłko", few: "{count} jabłka", other: "{count} jabłek" } },
      },
    });

    const inPolish = [1, 2, 5].map((count) => t("pl", "apples", { count }));
    expect(inPolish).toEqual(["1 jabłko", "2 jabłka", "5 jabłek"]);
    expect(t("ja", "apples", { count: 1 })).toBe("リンゴ1個");
    // French uses `one` for 0, but this text is in English.
    expect(t("fr", "apples", { count: 0 })).toBe("0 apples");
  });

  test("a group can have a text called `other`", () => {
    const reason: "spam" | "other" = "other";
    expect(t("de", `reasons.${reason}`)).toBe("Etwas anderes");
  });

  test("puts values in as they are", () => {
    expect(t("de", "greeting", { name: "{name}" })).toBe("Hallo, {name}!");
    expect(t("de", "greeting", { name: "$&" })).toBe("Hallo, $&!");
    expect(t("de", "greeting", { name: "" })).toBe("Hallo, !");
  });

  test("leaves braces that aren't a placeholder", () => {
    const json = 'Send { "a": {} }.';
    const { t } = defineI18n({ fallback: "en-US", locales: { "en-US": { json } } });
    expect(t("en-US", "json")).toBe(json);
  });

  test("throws if it can't make the text", () => {
    const texts: Record<string, string> = { winner: "{constructor} won." };
    const { t } = defineI18n({ fallback: "en-US", locales: { "en-US": texts } });

    expect(() => t("de", "winner")).toThrow('The text "winner" needs a value for {constructor}');
    expect(() => t("de", "loser")).toThrow(`There's no text called "loser" in en-US`);
    expect(() => t("de", "constructor")).toThrow(`There's no text called "constructor" in en-US`);
  });
});

describe("defineI18n()", () => {
  test("lists everything that the fallback doesn't have", () => {
    const texts = {
      greeting: "Hallo, {nam}!",
      shop: { soldOut: { one: "Weg", other: "Alle weg" }, sold: "Verkauft." },
      reasons: "Grund",
    };
    expect(define(texts)).toThrow(
      new Error(
        [
          "These translations don't match en-US:",
          `  de: "greeting" can't use {nam}`,
          `  de: "shop.soldOut" can't use {count}`,
          `  de: there's no "shop.sold"`,
          `  de: "reasons" should be a group`,
        ].join("\n"),
      ),
    );
    expect(define({ greeting: { formal: "Guten Tag" } })).toThrow('"greeting" should be a text');
  });

  test("leaves commands and modals to the app", () => {
    expect(define({ commands: { buy: { name: "kaufen" } }, modals: {} })).not.toThrow();
  });
});

// The HTTP versions take the same arguments, so one set of types is enough.
const runtimes = [
  {
    ...gateway,
    runtime: "Gateway",
    testBot,
    createApp: (config: Omit<gateway.HarmoniaConfig, "state">) =>
      new gateway.Harmonia({ ...config, state: createMemoryStore() }),
  },
  {
    ...(http as any as typeof gateway),
    runtime: "HTTP",
    testBot: httpBot as any as typeof testBot,
    createApp: (config: any) =>
      http.createHandler({ ...config, publicKey: "", state: createMemoryStore() }),
  },
];

const run = () => "unused";

describe.each(runtimes)("over $runtime", (library) => {
  const { button, command, createApp, defineModule, field, messageCommand, modal, option } =
    library;
  const { testBot, userCommand } = library;

  /** The translations that Discord receives for the commands. */
  function published(commands: gateway.AnyCommandDefinition[], texts: LocaleTexts) {
    const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, de: texts } });
    return JSON.parse(JSON.stringify(createApp({ modules: [{ commands }], i18n }).commandData()));
  }

  test("translates a command with its options and choices", () => {
    const size = option.string("Which size", {
      choices: [
        { name: "Small", value: "s" },
        { name: "Large", value: "l" },
      ],
    });
    const buy = command({ name: "buy", description: "Buy apples", options: { size }, run });
    const texts = {
      name: "kaufen",
      description: "Äpfel kaufen",
      options: { size: { name: "größe", description: "Welche Größe", choices: { s: "Klein" } } },
    };

    expect(published([buy], { commands: { buy: texts } })).toMatchObject([
      {
        name: "buy",
        name_localizations: { de: "kaufen" },
        description_localizations: { de: "Äpfel kaufen" },
        options: [
          {
            name: "size",
            name_localizations: { de: "größe" },
            description_localizations: { de: "Welche Größe" },
            choices: [
              { name: "Small", name_localizations: { de: "Klein" } },
              { name: "Large", value: "l" },
            ],
          },
        ],
      },
    ]);
  });

  test("translates subcommands and groups by name", () => {
    const list = command({ name: "list", description: "List notes", run });
    const add = command({ name: "add", description: "Add a note", run });
    const admin = command.group({ name: "admin", description: "Manage", commands: [add] });
    const notes = command({
      name: "notes",
      description: "Notes",
      commands: [list],
      groups: [admin],
    });
    const commands = {
      list: { name: "liste" },
      admin: { name: "verwaltung", commands: { add: { name: "neu" } } },
    };

    expect(published([notes], { commands: { notes: { commands } } })).toMatchObject([
      {
        name: "notes",
        options: [
          { name: "list", name_localizations: { de: "liste" } },
          {
            name: "admin",
            name_localizations: { de: "verwaltung" },
            options: [{ name: "add", name_localizations: { de: "neu" } }],
          },
        ],
      },
    ]);
  });

  test("translates commands in the Apps menu, and ones that share a name", () => {
    const commands = [
      command({ name: "report", description: "Report someone", run }),
      userCommand({ name: "report", run }),
      messageCommand({ name: "Quote", run }),
    ];
    const texts = {
      report: { name: "melden", description: "Melden" },
      Quote: { name: "Zitieren" },
    };

    expect(published(commands, { commands: texts })).toMatchObject([
      { name_localizations: { de: "melden" }, description_localizations: { de: "Melden" } },
      { type: 2, name_localizations: { de: "melden" } },
      { type: 3, name_localizations: { de: "Zitieren" } },
    ]);
  });

  test("a command's own translations go first", () => {
    const translations = { de: { name: "zitat" }, fr: { name: "citer" } };
    const quote = command({ name: "quote", description: "Quote", translations, run });
    const texts = { name: "zitieren", description: "Zitieren" };

    const [data] = published([quote], { commands: { quote: texts } });
    expect(data.name_localizations).toEqual({ de: "zitat", fr: "citer" });
    expect(data.description_localizations).toBeUndefined();
  });

  test("Americans don't get the British translation", () => {
    const options = { shade: option.string("Pick a color") };
    const color = command({ name: "color", description: "Pick a color", options, run });
    const british = {
      commands: { color: { name: "colour", options: { shade: { description: "Pick a colour" } } } },
    };
    const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, "en-GB": british } });
    const [data] = createApp({ modules: [{ commands: [color] }], i18n }).commandData();

    expect(data).toMatchObject({
      name_localizations: { "en-US": "color", "en-GB": "colour" },
      options: [
        { description_localizations: { "en-US": "Pick a color", "en-GB": "Pick a colour" } },
      ],
    });
  });

  test("the app lists every translation of something it doesn't have", () => {
    const constructor = command({ name: "constructor", description: "Show a team", run });
    const options = { amount: option.integer("How many") };
    const buy = command({ name: "buy", description: "Buy apples", options, run });
    const report = modal({
      id: "report",
      title: "Report",
      fields: { why: field.text("Why?") },
      run,
    });
    const module = defineModule({ commands: [constructor, buy], components: [report] });
    const i18n = defineI18n({
      fallback: "en-US",
      locales: {
        "en-US": {},
        de: {
          commands: {
            buy: { options: { amuont: { name: "anzahl" } }, name: "kaufen" },
            sell: { name: "verkaufen" },
          },
          modals: { report: { content: "Hallo", fields: { why: { placeholder: "Spam" } } } },
        },
        fr: { modals: { repotr: { title: "Signaler" } } },
      },
    });

    expect(() => createApp({ modules: [module], i18n })).toThrow(
      new Error(
        [
          "These translations don't match the app:",
          `  de: there's no "commands.buy.options.amuont"`,
          `  de: there's no "commands.sell"`,
          `  de: there's no "modals.report.content"`,
          `  de: there's no "modals.report.fields.why.placeholder"`,
          `  fr: there's no "modals.repotr"`,
        ].join("\n"),
      ),
    );
  });

  test("a command called `constructor` stays as it is without a translation", () => {
    const team = command({ name: "constructor", description: "Show a team", run });
    expect(published([team], { commands: {} })[0].name_localizations).toBeUndefined();
  });

  const report = modal({
    id: "report",
    title: "Report",
    content: "Only mods see this.",
    fields: {
      why: field.select("Why?", {
        customId: "reason",
        placeholder: "Pick one",
        options: [{ label: "Spam", value: "spam", description: "Ads" }, "Cheating"],
      }),
      details: field.paragraph("Details", { description: "Any links?" }).optional(),
    },
    run: ({ fields, interaction }) => `${fields.why}, ${interaction.locale}`,
  });
  const reportCommand = command({
    name: "report",
    description: "Report someone",
    run: () => report(),
  });
  const moderation = defineModule({ commands: [reportCommand], components: [report] });
  const i18n = defineI18n({
    fallback: "en-US",
    locales: {
      "en-US": {},
      de: {
        modals: {
          report: {
            title: "Melden",
            content: "Nur Mods sehen das.",
            fields: {
              why: {
                label: "Warum?",
                placeholder: "Such eins aus",
                options: { spam: { description: "Werbung" }, Cheating: "Schummeln" },
              },
              details: { label: "Einzelheiten", description: "Links?" },
            },
          },
        },
      },
    },
  });

  test("opens a modal in the user's language", async () => {
    const bot = testBot({ modules: [moderation], i18n });

    const original = await bot.command("report");
    expect(original.modal).toMatchObject({
      title: "Report",
      components: [
        { content: "Only mods see this." },
        { label: "Why?", component: { placeholder: "Pick one" } },
        { label: "Details", description: "Any links?" },
      ],
    });

    const german = await bot.command("report", {}, { as: { username: "anna", locale: "de" } });
    expect(german.modal).toMatchObject({
      title: "Melden",
      components: [
        { content: "Nur Mods sehen das." },
        {
          label: "Warum?",
          component: {
            custom_id: "reason",
            placeholder: "Such eins aus",
            options: [
              { label: "Spam", value: "spam", description: "Werbung" },
              { label: "Schummeln", value: "Cheating" },
            ],
          },
        },
        {
          label: "Einzelheiten",
          description: "Links?",
          component: { custom_id: "details", required: false },
        },
      ],
    });
    const reply = await german.submit({ reason: "Cheating" });
    expect(reply.content).toBe("Cheating, de");
  });

  test("a test can use some of the app's modules", async () => {
    const texts = { commands: { sell: { name: "verkaufen" } }, modals: { sell: { title: "?" } } };
    const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, de: texts } });
    const bot = testBot({ modules: [moderation], i18n });
    expect((await bot.command("report")).modal?.title).toBe("Report");
  });

  test("a test bot's locale is for the server and everyone in it", async () => {
    const seen: string[] = [];
    const greet = button({
      id: "greet",
      run: ({ interaction: { locale } }) => t(locale, "greeting", { name: "Anna" }),
    });
    const { logged, logger } = errorLog();
    const start = command({
      name: "start",
      description: "Start",
      run({ interaction }) {
        const server =
          "guild_locale" in interaction ? interaction.guild_locale : interaction.guildLocale;
        seen.push(interaction.locale, String(server));
        const wave = greet({ label: t(interaction.locale, "shop.soldOut") });
        return { content: "-", components: [{ type: 1, components: [wave] }] };
      },
    });
    const module = defineModule({ commands: [start], components: [greet] });
    const bot = testBot({ modules: [module], locale: "de", logger });

    const reply = await bot.command("start");
    expect((await reply.click("Ausverkauft.")).content).toBe("Hallo, Anna!");
    await bot.command("start", {}, { as: { username: "sam", locale: "fr" } });
    expect(seen).toEqual(["de", "de", "fr", "de"]);
    expect(logged).toEqual([]);
  });

  test("a missing value goes to `onError`", async () => {
    const { logged, logger } = errorLog();
    const greet = command({
      name: "greet",
      description: "Greet",
      run: () => t("de", "greeting", {} as { name: string }),
      onError: ({ error }) => error.message,
    });
    const bot = testBot({ modules: [{ commands: [greet] }], logger });
    expect((await bot.command("greet")).content).toContain("needs a value for {name}");
    expect(logged).toHaveLength(1);
  });
});

test("a modal is in the user's language, or else in the fallback", async () => {
  const rename = gateway.modal({
    id: "rename",
    title: "Rename",
    state: z.string(),
    fields: { name: gateway.field.text("Name", { value: "New" }) },
    run,
  });
  const german = { title: "Umbenennen", fields: { name: { value: "Neu" } } };
  const i18n = defineI18n({
    fallback: "en-US",
    locales: {
      "en-US": { modals: { rename: { title: "New name" } } },
      de: { modals: { rename: german } },
      fr: {},
    },
  });
  const about = { name: "rename", description: "Rename it" };
  const open = gateway.command({ ...about, run: () => rename({ state: "1" }) });
  const bot = testBot({ modules: [{ commands: [open], components: [rename] }], i18n });
  const opened = async (locale: "de" | "en-US" | "fr") =>
    (await bot.command("rename", {}, { as: { username: locale, locale } })).modal;

  expect(await opened("en-US")).toMatchObject({ title: "New name" });
  expect(await opened("de")).toMatchObject({
    title: "Umbenennen",
    components: [{ label: "Name", component: { value: "Neu" } }],
  });
  // The French file doesn't have it, so it's the fallback's.
  expect(await opened("fr")).toMatchObject({ title: "New name" });
});

test("the Gateway test server has the test's locale", async () => {
  const where = gateway.command({
    name: "where",
    description: "Where am I?",
    run: ({ interaction }) => interaction.guild!.preferredLocale,
  });
  const bot = testBot({ modules: [{ commands: [where] }], locale: "de" });
  expect((await bot.command("where")).content).toBe("de");
});
