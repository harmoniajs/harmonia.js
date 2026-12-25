import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  InteractionType,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalMessageModalSubmitInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import type { APIModalSubmitInteraction } from "discord-api-types/v10";
import { z } from "zod";
import { defineI18n } from "../src/i18n.js";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import { createForms } from "../src/internal/forms.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot } from "../src/testing.js";
import * as ui from "../src/ui.js";
import { errorLog } from "./error-log.js";
import { gatewayDiscord, replied, repliedPrivately } from "./gateway-discord.js";
import { httpDiscord } from "./http-discord.js";

const about = { name: "report", description: "Report someone" };
const details = "He's spamming";
const sam = { id: "7", username: "sam" };
const gone = "This interaction is no longer available.";

afterEach(() => void setSystemTime());

// The HTTP versions do the same with the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

describe.each(runtimes)("over $runtime", (runtime) => {
  const { button, command, ephemeral, field, guard, messageCommand, modal } = runtime;
  const { option, testBot, userCommand } = runtime;

  const problem = modal({
    title: "Report a problem",
    content: "Only mods see this.",
    fields: { details: field.paragraph("What happened?") },
  });

  test("a command opens its modal first, and `run` gets the options and the fields", async () => {
    const report = command({
      ...about,
      options: {
        player: option.user("Who"),
        proof: option.attachment("A screenshot"),
        times: option.integer("How often").default(1),
      },
      modal: problem,
      run: ({ options: { player, proof, times }, fields, interaction }) =>
        [player.id, proof.size, times, fields.details, interaction.type].join(),
    });
    const bot = testBot({ modules: [{ commands: [report] }] });
    const opened = await bot.command("report", { player: sam, proof: { name: "a.png", size: 5 } });
    expect(opened.modal).toMatchObject({
      title: "Report a problem",
      components: [
        { content: "Only mods see this." },
        { label: "What happened?", component: { custom_id: "details" } },
      ],
    });
    const { content } = await opened.submit({ details });
    expect(content).toBe(["7", 5, 1, details, InteractionType.ModalSubmit].join());
  });

  test("the same modal works for a subcommand, and for commands in the Apps menu", async () => {
    const bot = testBot({
      modules: [
        {
          commands: [
            command({
              name: "report",
              description: "Report",
              groups: [
                command.group({
                  name: "the",
                  description: "The",
                  commands: [
                    command({
                      name: "server",
                      description: "Server",
                      modal: problem,
                      run: ({ fields }) => `Server: ${fields.details}`,
                    }),
                  ],
                }),
              ],
            }),
            userCommand({
              name: "Report user",
              modal: problem,
              run: ({ target, fields }) => `${target.id}: ${fields.details}`,
            }),
            messageCommand({
              name: "Report message",
              modal: problem,
              run: ({ target, fields }) => `${target.content}: ${fields.details}`,
            }),
          ],
        },
      ],
    });
    const submit = async (opened: ReturnType<typeof bot.command>) =>
      (await (await opened).submit({ details })).content;
    expect(await submit(bot.command("report the server"))).toBe(`Server: ${details}`);
    expect(await submit(bot.userCommand("Report user", sam))).toBe(`7: ${details}`);
    const spam = { content: "Buy now!" };
    expect(await submit(bot.messageCommand("Report message", spam))).toBe(`Buy now!: ${details}`);
  });

  test("two people can fill it in at the same time", async () => {
    const report = command({
      ...about,
      options: { player: option.string("Who") },
      modal: problem,
      run: ({ options, fields }) => `${options.player}: ${fields.details}`,
    });
    const bot = testBot({ modules: [{ commands: [report] }] });
    const first = await bot.command("report", { player: "sam" }, { as: { username: "a" } });
    const second = await bot.command("report", { player: "alex" }, { as: { username: "b" } });
    expect((await second.submit({ details: "2" })).content).toBe("alex: 2");
    expect((await first.submit({ details: "1" })).content).toBe("sam: 1");
  });

  test("a button's `run` gets its state and the fields", async () => {
    const deny = button({
      id: "deny",
      state: z.object({ order: z.string() }),
      update: true,
      consume: "once",
      modal: problem,
      run: ({ state, fields }) => ({
        content: `Order ${state.order}: ${fields.details}`,
        components: [],
      }),
    });
    const order = command({
      ...about,
      run: () => ({
        content: "Pizza?",
        components: [ui.row(deny({ label: "Deny", state: { order: "12" } }))],
      }),
    });
    const bot = testBot({ modules: [{ commands: [order], components: [deny] }] });
    const message = await bot.command("report");
    // Closing the modal doesn't use up the button.
    expect((await message.click("Deny")).modal).toMatchObject({ title: "Report a problem" });
    const opened = await message.click("Deny");
    await opened.submit({ details: "Too expensive" });
    expect(message.content).toBe("Order 12: Too expensive");
    expect((await opened.submit({ details: "Again" })).content).toBe(gone);
  });

  test("a button with a modal can leave its message as it is", async () => {
    const sent: string[] = [];
    const reply = button({
      id: "reply",
      modal: problem,
      run: ({ fields }) => void sent.push(fields.details),
    });
    const open = command({
      ...about,
      run: () => ({ content: "Hi!", components: [ui.row(reply({ label: "Reply" }))] }),
    });
    const bot = testBot({ modules: [{ commands: [open], components: [reply] }] });
    const message = await bot.command("report");
    await (await message.click("Reply")).submit({ details });
    expect([message.content, sent]).toEqual(["Hi!", [details]]);
  });

  test("guards run before it opens, and again when it's submitted", async () => {
    let open = false;
    let checks = 0;
    const { allow, deny } = runtime;
    const whenOpen = guard(() => allow({ checked: ++checks }));
    const report = command({
      ...about,
      guards: [whenOpen],
      modal: problem,
      run: ({ guards }) => `Checked ${guards.checked} times.`,
    });
    const isOpen = guard(() => (open ? allow() : deny("Closed.")));
    const bot = testBot({ modules: [{ commands: [report], guards: [isOpen] }] });
    expect((await bot.command("report")).content).toBe("Closed.");
    open = true;
    const opened = await bot.command("report");
    expect((await opened.submit({ details })).content).toBe("Checked 2 times.");
    open = false;
    expect((await opened.submit({ details })).content).toBe("Closed.");
  });

  test("a cooldown starts when the modal is submitted", async () => {
    const report = command({ ...about, cooldown: "10m", modal: problem, run: () => "Thanks!" });
    const bot = testBot({
      modules: [{ commands: [report] }],
      messages: { cooldown: "Slow down." },
    });
    await bot.command("report");
    const [first, second] = [await bot.command("report"), await bot.command("report")];
    expect((await first.submit({ details })).content).toBe("Thanks!");
    expect((await second.submit({ details })).content).toBe("Slow down.");
    const refused = await bot.command("report");
    expect([refused.content, refused.modal]).toEqual(["Slow down.", undefined]);
  });

  test("`defer` and `ephemeral` are for the submission", async () => {
    const report = command({
      ...about,
      defer: true,
      ephemeral: true,
      modal: problem,
      run: async ({ fields }) => fields.details,
    });
    const bot = testBot({ modules: [{ commands: [report] }] });
    const reply = await (await bot.command("report")).submit({ details });
    expect(reply).toMatchObject({ content: details, ephemeral: true });
  });

  test("`onError` gets the fields once they're submitted", async () => {
    const { logged, logger } = errorLog();
    let broken = true;
    const flaky = guard(() => {
      if (broken) throw new Error("The database is down");
      return runtime.allow();
    });
    const report = command({
      ...about,
      options: { player: option.string("Who") },
      guards: [flaky],
      modal: problem,
      run() {
        throw new Error("No mods");
      },
      onError: ({ error, options, fields }) =>
        ephemeral([error.message, options.player, fields?.details].join()),
    });
    const bot = testBot({ modules: [{ commands: [report] }], logger });
    expect((await bot.command("report", { player: "sam" })).content).toBe(
      "The database is down,sam,",
    );
    broken = false;
    const opened = await bot.command("report", { player: "sam" });
    expect((await opened.submit({ details })).content).toBe(`No mods,sam,${details}`);
    expect(logged).toHaveLength(2);
  });

  test("it's in the user's language", async () => {
    const report = command({ ...about, modal: problem, run: () => "Thanks!" });
    const nested = command({ name: "mods", description: "Mods", commands: [report] });
    const reply = button({ id: "reply", modal: problem, run: () => "Sent." });
    const open = userCommand({
      name: "Reply",
      run: () => ({ components: [ui.row(reply({ label: "Reply" }))] }),
    });
    const modules = [{ commands: [nested, report, open], components: [reply] }];
    const texts = (title: string) => ({ modal: { title, fields: { details: "Was ist los?" } } });
    const de = {
      commands: { report: texts("Melden"), mods: { commands: { report: texts("Mods rufen") } } },
      modals: { reply: { title: "Antworten" } },
    };
    const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, de } });
    const bot = testBot({ modules, i18n, locale: "de" });
    const label = { components: [{ content: problem.content }, { label: "Was ist los?" }] };
    expect((await bot.command("report")).modal).toMatchObject({ title: "Melden", ...label });
    expect((await bot.command("mods report")).modal).toMatchObject({ title: "Mods rufen" });
    const message = await bot.userCommand("Reply", sam);
    expect((await message.click("Reply")).modal).toMatchObject({ title: "Antworten" });
    const english = await bot.command("report", {}, { as: { username: "alex", locale: "en-US" } });
    expect(english.modal).toMatchObject({ title: "Report a problem" });
  });

  test("a translation for something that it doesn't have is a mistake", () => {
    const report = command({ ...about, modal: problem, run: () => "Thanks!" });
    const de = { commands: { report: { modal: { fields: { detials: "Was?" } } } } };
    const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, de } });
    const state = createMemoryStore();
    const modules = [{ commands: [report] }];
    const create = () =>
      runtime.runtime === "HTTP"
        ? http.createHandler({ publicKey: "", modules: modules as any, i18n, state })
        : new gateway.Harmonia({ modules, i18n, state });
    expect(create).toThrow(`there's no "commands.report.modal.fields.detials"`);
  });
});

test("on Discord.js, a command's modal ends when the bot restarts", async () => {
  const { command, field, modal } = gateway;
  const state = createMemoryStore();
  const start = () => {
    const form = modal({ title: "Report", fields: { details: field.text("Why?") } });
    const report = command({ ...about, modal: form, run: ({ fields }) => fields.details });
    return gatewayDiscord({ modules: [{ commands: [report] }], state });
  };
  const [before, after] = [await start(), await start()];
  const [opened] = await before.command("report");
  const { custom_id } = opened!.body.data;
  expect(await after.submit(custom_id, { details })).toMatchObject([repliedPrivately(gone)]);
  expect(await before.submit(custom_id, { details })).toMatchObject([replied(details)]);
});

test("a command is forgotten an hour after its modal opened", () => {
  const forms = createForms<string>();
  setSystemTime(new Date("2026-01-01T12:00:00Z"));
  const first = forms.keep("first");
  setSystemTime(new Date("2026-01-01T12:30:00Z"));
  const second = forms.keep("second");
  setSystemTime(new Date("2026-01-01T13:00:00Z"));
  forms.keep("third");
  expect([forms.find(first), forms.find(second)]).toEqual([undefined, "second"]);
});

test("over HTTP, any handler can answer a command's modal, for an hour", async () => {
  const { command, field, modal, option } = http;
  const report = command({
    ...about,
    options: { player: option.user("Who") },
    modal: modal({ title: "Report", fields: { details: field.text("Why?") } }),
    run: ({ options, fields }) => `${options.player.username}: ${fields.details}`,
  });
  const bot = httpDiscord({ commands: [report], state: createMemoryStore() });
  setSystemTime(new Date("2026-01-01T12:00:00Z"));
  const { data: opened } = await bot.send({
    type: InteractionType.ApplicationCommand,
    user: { id: "owner" },
    data: {
      type: ApplicationCommandType.ChatInput,
      name: "report",
      options: [{ type: ApplicationCommandOptionType.User, name: "player", value: sam.id }],
      resolved: { users: { [sam.id]: sam } },
    },
  });
  setSystemTime(new Date("2026-01-01T12:59:00Z"));
  const { data: reply } = await bot.submit(opened.custom_id, { details });
  expect(reply.content).toBe(`sam: ${details}`);
  setSystemTime(new Date("2026-01-01T13:01:00Z"));
  const { data: late } = await bot.submit(opened.custom_id, { details });
  expect(late.content).toBe(gone);
});

test("over HTTP, a command's guards read its own interaction both times", async () => {
  const { allow, field, guard, messageCommand, modal } = http;
  const ids: string[] = [];
  const inspect = guard.message(({ interaction, target }) => {
    ids.push(interaction.data.name);
    return allow({ size: target.content.length });
  });
  const report = messageCommand({
    name: "Report message",
    guards: [inspect],
    modal: modal({ title: "Report", fields: { details: field.text("Why?") } }),
    run({ guards, interaction }) {
      const submitted: APIModalSubmitInteraction = interaction;
      return `${guards.size} ${submitted.data.components.length}`;
    },
  });
  const bot = httpBot({ modules: [{ commands: [report] }] });
  const opened = await bot.messageCommand("Report message", { content: "Buy now!" });
  expect((await opened.submit({ details })).content).toBe("8 1");
  expect(ids).toEqual(["Report message", "Report message"]);
});

test("over HTTP, a command with a modal needs a store", () => {
  const { command, createHandler, field, modal } = http;
  const form = modal({ title: "Report", fields: { details: field.text("Why?") } });
  const report = command({ ...about, modal: form, run: () => "Thanks!" });
  const mods = command({ name: "mods", description: "Mods", commands: [report] });
  expect(() => createHandler({ publicKey: "", commands: [mods] })).toThrow("Set `state`");
});

test("over HTTP, a button's guards can read the click and the submission", async () => {
  const { allow, button, field, modal } = http;
  const inspect = button({
    id: "reply",
    guards: [({ interaction }) => allow({ message: interaction.message?.content })],
    modal: modal({ title: "Reply", fields: { details: field.text("What?") } }),
    run: ({ guards, fields }) => `${guards.message} ${fields.details}`,
  });
  const run = () => ({ content: "Hi!", components: [ui.row(inspect({ label: "Reply" }))] });
  const open = http.command({ ...about, run });
  const bot = httpBot({ modules: [{ commands: [open], components: [inspect] }] });
  const opened = await (await bot.command("report")).click("Reply");
  expect((await opened.submit({ details })).content).toBe(`Hi! ${details}`);
});

test("the types tell a modal for a command from one with its own `run`", () => {
  const { button, command, defineModule, field, messageCommand, modal } = gateway;
  const fields = { details: field.text("Why?") };
  const form = modal({ title: "Report", fields });
  const component = modal({ id: "report", title: "Report", fields, run: () => "Thanks!" });

  command({
    ...about,
    modal: form,
    onError({ fields, interaction }) {
      const either: ChatInputCommandInteraction | ModalSubmitInteraction = interaction;
      // @ts-expect-error the modal may not have opened
      return either.id + fields.details;
    },
    run({ fields, interaction }) {
      const submitted: ModalSubmitInteraction = interaction;
      const text: string = fields.details;
      // @ts-expect-error not one of the fields
      return submitted.id + text + fields.other;
    },
  });
  button({
    id: "deny",
    modal: { title: "Why?", fields },
    run({ fields, interaction }) {
      const submitted: ModalMessageModalSubmitInteraction = interaction;
      return submitted.message.content + fields.details;
    },
  });
  // An inline `modal()` has to give `run` its fields too.
  messageCommand({
    name: "Report",
    modal: modal({ title: "Report", fields: { details: field.text("Why?") } }),
    run: ({ fields }) => fields.details,
  });
  button({
    id: "plain",
    run({ interaction }) {
      const click: ButtonInteraction = interaction;
      return click.id;
    },
  });
  // @ts-expect-error there's no modal
  command({ ...about, run: ({ fields }) => fields.details });
  // @ts-expect-error it has its own `run`, so call it in a handler
  command({ ...about, modal: component, run: () => "Thanks!" });
  // @ts-expect-error nothing says what to do with it, so it goes on a command or button
  defineModule({ components: [form] });
  // @ts-expect-error only a command or button can open it
  expect(() => form()).toThrow();
});
