import { expect, test } from "bun:test";
import {
  ComponentType,
  InteractionResponseType,
  InteractionType,
  type APIMessage,
  type APIMessageComponentInteraction,
} from "discord-api-types/v10";
import { z } from "zod";
import {
  allow,
  button,
  channelSelect,
  command,
  createHandler,
  defineModule,
  deny,
  ephemeral,
  field,
  guard,
  mentionableSelect,
  modal,
  roleSelect,
  stringSelect,
  userSelect,
  type HttpConfig,
  type HttpResult,
  type SlashContext,
} from "../src/http.js";
import { createResponder } from "../src/internal/http-responder.js";
import { httpClick } from "../src/internal/http-views.js";
import { createMemoryStore } from "../src/stores/memory.js";
import * as ui from "../src/ui.js";
import { httpDiscord, publicKey } from "./http-discord.js";

const reply = (run: (context: SlashContext) => HttpResult | Promise<HttpResult>) =>
  command({ name: "run", description: "Run", run });

/** Runs `/run`, which sends one control, and returns the control's custom ID. */
async function control(bot: ReturnType<typeof httpDiscord>): Promise<string> {
  const { data } = await bot.command("run");
  return data.components[0].components[0].custom_id;
}

test("a button keeps its state and owner across handlers", async () => {
  const greet = button({
    id: "greet",
    state: z.object({ at: z.iso.datetime().transform((value) => new Date(value)) }),
    run: ({ state, interaction }) =>
      `${state.at.getUTCFullYear()} ${interaction.member?.user.id ?? "nobody"}`,
  });
  const bot = httpDiscord({
    state: createMemoryStore(),
    components: [greet],
    commands: [
      reply(async ({ make }) => ({
        content: "Hi",
        components: [
          ui.row(await make(greet, { label: "Greet", state: { at: "2026-01-02T00:00:00Z" } })),
        ],
      })),
    ],
  });
  const id = await control(bot);
  expect(await bot.click(id)).toMatchObject({ type: 4, data: { content: "2026 owner" } });
  const stranger = await bot.click(id, { user: "stranger" });
  expect(stranger).toMatchObject({
    type: 4,
    data: { content: "This interaction belongs to someone else.", flags: 64 },
  });
  expect((await bot.click(id, { type: ComponentType.UserSelect })).data.flags).toBe(64);
  expect((await bot.click("h:unknown")).data.flags).toBe(64);
  expect(bot.calls).toEqual([]);
});

test("a one-use button runs once, and only after its guards allow it", async () => {
  let open = false;
  let runs = 0;
  const claim = button({
    id: "claim",
    consume: "once",
    guards: [() => (open ? allow({ prize: "cake" }) : deny(ephemeral("Not yet.")))],
    run: ({ guards }) => `${guards.prize} ${++runs}`,
  });
  const bot = httpDiscord({
    state: createMemoryStore(),
    components: [claim],
    commands: [
      reply(async ({ make }) => ({
        components: [ui.row(await make(claim, { label: "Claim", shared: true }))],
      })),
    ],
  });
  const id = await control(bot);
  expect((await bot.click(id)).data).toMatchObject({ content: "Not yet.", flags: 64 });
  open = true;
  const answers = await Promise.all([
    bot.click(id, { user: "one" }),
    bot.click(id, { user: "two" }),
  ]);
  const contents = answers.map(({ data }) => data.content).sort();
  expect(contents).toEqual(["This interaction is no longer available.", "cake 1"]);
});

test("a button whose state no longer fits is unavailable until the change is undone", async () => {
  const state = createMemoryStore();
  const ship = { id: "ship", defer: true, onError: () => "unreachable" };
  const before = button({
    ...ship,
    state: z.object({ order: z.string() }),
    run: ({ state }) => `Shipped ${state.order}`,
  });
  const after = button({
    ...ship,
    state: z.object({ orderId: z.string() }),
    run: ({ state }) => `Shipped ${state.orderId}`,
  });
  const old = httpDiscord({
    state,
    components: [before],
    commands: [
      reply(async ({ make }) => ({
        components: [ui.row(await make(before, { label: "Ship", state: { order: "7" } }))],
      })),
    ],
  });
  const id = await control(old);
  const bot = httpDiscord({ state, components: [after], onError: () => "unreachable" });

  expect(await bot.click(id)).toMatchObject({
    type: 4,
    data: { content: "This interaction is no longer available.", flags: 64 },
  });
  expect(bot.logged).toMatchObject([{ handler: "ship" }]);
  expect(bot.logged[0]?.error.message).toContain("orderId");

  expect(await old.click(id)).toMatchObject({ type: 5 });
  expect(old.calls).toMatchObject([{ method: "PATCH", body: { content: "Shipped 7" } }]);
});

test("a control can update its message, reply privately or finish silently", async () => {
  const results = {
    text: "Saved",
    components: ui.message("Saved"),
    private: ephemeral("Only you"),
    silent: undefined,
  };
  type Kind = keyof typeof results;
  const settings = { state: z.enum(["text", "components", "private", "silent"]), update: true };
  const now = button({ id: "now", ...settings, run: ({ state }) => results[state] });
  const later = button({
    id: "later",
    ...settings,
    defer: true,
    run: ({ state }) => results[state],
  });
  function fail(): never {
    throw new Error("private detail");
  }
  const broken = button({ id: "broken", ...settings, defer: true, run: fail });
  const create = async (kind: Kind, from: typeof now) => {
    const bot = httpDiscord({
      state: createMemoryStore(),
      components: [now, later, broken],
      commands: [
        reply(async ({ make }) => ({
          components: [ui.row(await make(from, { label: "Go", state: kind }))],
        })),
      ],
    });
    return { answer: await bot.click(await control(bot)), calls: bot.calls, logged: bot.logged };
  };
  expect((await create("text", now)).answer).toMatchObject({ type: 7, data: { content: "Saved" } });
  expect((await create("components", now)).answer.data).toMatchObject({
    content: null,
    embeds: [],
    flags: 32768,
  });
  expect((await create("private", now)).answer).toMatchObject({ type: 4, data: { flags: 64 } });
  expect(await create("silent", now)).toMatchObject({ answer: { type: 6 }, calls: [] });

  const updated = await create("text", later);
  expect(updated.answer).toMatchObject({ type: 6 });
  expect(updated.calls).toMatchObject([
    { method: "PATCH", path: "/messages/@original", body: { content: "Saved" } },
  ]);
  const hidden = await create("private", later);
  expect(hidden.calls).toMatchObject([
    { method: "POST", path: "", body: { content: "Only you", flags: 64 } },
  ]);
  expect(await create("silent", later)).toMatchObject({ answer: { type: 6 }, calls: [] });
  const failed = await create("text", broken);
  expect(failed.calls).toMatchObject([
    {
      method: "POST",
      path: "",
      body: { content: "Something went wrong.", flags: 64 },
    },
  ]);
  expect(failed.logged).toMatchObject([
    { handler: "broken", error: { message: "private detail" } },
  ]);
});

test("selects validate or resolve their values in order", async () => {
  const seen: unknown[] = [];
  const run = ({ values }: { values: unknown[] }) => {
    seen.push(values);
    return "ok";
  };
  const color = stringSelect({ id: "color", value: z.enum(["red", "blue"]), run });
  const user = userSelect({ id: "user", run });
  const role = roleSelect({ id: "role", run });
  const channel = channelSelect({ id: "channel", channelTypes: [0], run });
  const either = mentionableSelect({ id: "either", run });
  const bot = httpDiscord({
    state: createMemoryStore(),
    components: [color, user, role, channel, either],
    commands: [
      reply(async ({ make }) => ({
        components: [
          ui.row(
            await make(color, {
              options: [
                { label: "Red", value: "red" },
                { label: "Blue", value: "blue" },
              ],
            }),
          ),
          ui.row(await make(user, { maxValues: 2 })),
          ui.row(await make(role)),
          ui.row(await make(channel)),
          ui.row(await make(either)),
        ],
      })),
    ],
  });
  const { data } = await bot.command("run");
  const controls = data.components.map((row: any) => row.components[0]);
  expect(controls[3]).toMatchObject({ type: 8, channel_types: [0] });
  const ids = controls.map((item: any) => item.custom_id);
  const users = { "1": { id: "1" }, "2": { id: "2" } };
  const roles = { "3": { id: "3" } };
  await bot.click(ids[0], { type: 3, values: ["blue", "red"] });
  await bot.click(ids[1], { type: 5, values: ["2", "1"], resolved: { users } });
  await bot.click(ids[2], { type: 6, values: ["3"], resolved: { roles } });
  await bot.click(ids[3], { type: 8, values: ["4"], resolved: { channels: { "4": { id: "4" } } } });
  await bot.click(ids[4], { type: 7, values: ["3", "1"], resolved: { users, roles } });
  expect(seen).toEqual([
    ["blue", "red"],
    [{ id: "2" }, { id: "1" }],
    [{ id: "3" }],
    [{ id: "4" }],
    [{ id: "3" }, { id: "1" }],
  ]);
  const forged = await bot.click(ids[0], { type: 3, values: ["green"] });
  expect(forged.data).toMatchObject({ content: "Something went wrong.", flags: 64 });
  expect(bot.logged).toMatchObject([{ handler: "color" }]);
});

test("a modal opens from a command and receives its fields and state", async () => {
  const feedback = modal({
    id: "feedback",
    title: "Feedback",
    state: z.object({ topic: z.string() }),
    fields: {
      details: field.paragraph("Details", { customId: "body" }),
      email: field.text("Email").optional(),
    },
    run: ({ state, fields }) => `${state.topic}: ${fields.details} (${fields.email ?? "none"})`,
  });
  const simple = modal({ id: "simple", title: "Simple", fields: {}, run: () => "ok" });
  const bot = httpDiscord({
    state: createMemoryStore(),
    components: [feedback, simple],
    commands: [
      reply(({ open }) => open(feedback, { state: { topic: "Docs" } })),
      command({ name: "simple", description: "Simple", run: ({ open }) => open(simple) }),
      command({ name: "late", description: "Late", defer: true, run: ({ open }) => open(simple) }),
    ],
  });
  const opened = await bot.command("run");
  expect(opened).toMatchObject({ type: 9, data: { title: "Feedback" } });
  expect(opened.data.components[0].component).toMatchObject({ custom_id: "body", type: 4 });
  const id = opened.data.custom_id;
  expect((await bot.submit(id, { body: "Nice", email: "" })).data.content).toBe(
    "Docs: Nice (none)",
  );
  expect((await bot.submit(id, { email: "a@b.c" })).data.flags).toBe(64);
  expect((await bot.command("simple")).type).toBe(9);
  await bot.command("late");
  expect(bot.calls.at(-1)?.body.content).toBe("Something went wrong.");
});

test("an ephemeral reply stays private after a public deferral, and files are uploaded", async () => {
  const files = [{ name: "a.txt", attachment: new TextEncoder().encode("Hello") }];
  const bot = httpDiscord({
    commands: [
      command({ name: "secret", description: "S", defer: true, run: () => ephemeral("Secret") }),
      command({ name: "file", description: "F", run: () => ({ content: "Here", files }) }),
    ],
  });
  expect(await bot.command("secret")).toEqual({ type: 5, data: {} });
  expect(bot.calls).toMatchObject([
    { method: "DELETE", path: "/messages/@original" },
    { method: "POST", body: { content: "Secret", flags: 64 } },
  ]);
  expect((await bot.command("file")).type).toBe(5);
  expect(bot.calls.at(-1)).toMatchObject({
    method: "PATCH",
    body: { content: "Here" },
    files: ["a.txt"],
  });
});

test("the fallback for a private reply to a public deferral is private too", async () => {
  const bot = httpDiscord({
    commands: [
      command({ name: "secret", description: "S", defer: true, run: () => ephemeral("Secret") }),
    ],
  });
  Object.assign(bot.failure, { status: 400, method: "POST" });

  await bot.command("secret");

  expect(bot.calls).toMatchObject([
    { method: "DELETE", path: "/messages/@original" },
    { method: "POST", body: { content: "Secret", flags: 64 } },
    { method: "POST", body: { content: "Something went wrong.", flags: 64 } },
  ]);
});

test("`send()` replies in a request of its own, and an error still gets through", async () => {
  const errors: string[] = [];
  const poll = command({
    name: "poll",
    description: "Start a poll",
    async run({ send }) {
      try {
        return await send("Pizza?");
      } catch (error) {
        errors.push((error as Error).message);
        throw error;
      }
    },
  });
  const bot = httpDiscord({ commands: [poll] });

  await bot.command("poll");
  const sent = {
    method: "POST",
    path: "/interactions/123/token/callback",
    body: { type: 4, data: { content: "Pizza?" } },
  };
  expect(bot.calls.splice(0)).toMatchObject([sent]);

  bot.failure.status = 400;
  expect(await bot.command("poll")).toMatchObject({
    type: 4,
    data: { content: "Something went wrong.", flags: 64 },
  });
  expect(bot.calls).toMatchObject([sent]);
  expect(errors).toEqual(["Discord reply failed (400)"]);
});

test("a long update is as private as the message that the button is on", async () => {
  const start = "A".repeat(2000);
  const read = button({ id: "read", update: true, defer: true, run: () => `${start}the end` });
  const state = createMemoryStore();
  const bot = httpDiscord({
    state,
    components: [read],
    commands: [
      reply(async ({ make }) => ({
        components: [ui.row(await make(read, { label: "Read" }))],
      })),
    ],
  });
  const id = await control(bot);

  for (const flags of [undefined, 64]) {
    bot.calls.length = 0;
    await bot.click(id, { flags });
    expect(bot.calls).toMatchObject([
      { method: "PATCH", body: { content: start } },
      { method: "POST", body: { content: "the end" } },
    ]);
    expect(bot.calls[1]?.body.flags).toBe(flags);
  }
});

test("app and module guards run before a handler's own", async () => {
  const order: string[] = [];
  const track = (name: string) => () => {
    order.push(name);
    return allow();
  };
  const own = guard.component(({ interaction }) => {
    order.push("own");
    return allow({ kind: interaction.type });
  });
  const press = button({ id: "press", guards: [own], run: ({ guards }) => `Kind ${guards.kind}` });
  const bot = httpDiscord({
    state: createMemoryStore(),
    guards: [track("app")],
    modules: [
      defineModule({
        guards: [track("module")],
        components: [press],
        commands: [
          reply(async ({ make }) => ({
            components: [ui.row(await make(press, { label: "Press" }))],
          })),
        ],
      }),
    ],
  });
  const id = await control(bot);
  expect(order.splice(0)).toEqual(["app", "module"]);
  expect((await bot.click(id)).data.content).toBe("Kind 3");
  expect(order).toEqual(["app", "module", "own"]);
});

test("run only gets values from the handler's own guards", async () => {
  const adds = (values: object) => () => allow(values);
  let values: unknown;
  const refund = command({
    name: "refund",
    description: "Refund an order",
    guards: [adds({ order: "A-1" })],
    run({ guards }) {
      values = guards;
      return "Refunded";
    },
  });
  const bot = httpDiscord({
    guards: [adds({ plan: "free" })],
    modules: [{ guards: [adds({ server: "Shop" })], commands: [refund] }],
  });

  await bot.command("refund");

  expect(values).toEqual({ order: "A-1" });
});

test("a guard listed many times runs once per interaction", async () => {
  let checks = 0;
  const inServer = guard(() => {
    checks++;
    return allow({ server: "Shop" });
  });
  const isStaff = inServer.and(({ guards }) => allow({ role: `${guards.server} staff` }));
  const isPremium = inServer.and(({ guards }) => allow({ plan: `${guards.server} premium` }));
  const refund = command({
    name: "refund",
    description: "Refund an order",
    guards: [isStaff, isPremium],
    run: ({ guards }) => `${guards.server}, ${guards.role}, ${guards.plan}`,
  });
  const bot = httpDiscord({
    guards: [inServer],
    modules: [{ guards: [isStaff], commands: [refund] }],
  });

  expect((await bot.command("refund")).data.content).toBe("Shop, Shop staff, Shop premium");
  expect(checks).toBe(1);

  await bot.command("refund");
  expect(checks).toBe(2);
});

test("a guard's value can't replace what the handler has", async () => {
  const refund = command({
    name: "refund",
    description: "Refund an order",
    guards: [() => allow({ interaction: "Mine" })],
    run: ({ interaction, guards }) => `${guards.interaction}, not ${interaction.type}`,
  });
  const bot = httpDiscord({ commands: [refund] });

  expect((await bot.command("refund")).data.content).toBe("Mine, not 2");
});

test("two guards can't add the same name", async () => {
  const refund = command({
    name: "refund",
    description: "Refund an order",
    guards: [() => allow({ order: "A-1" }), () => allow({ order: "B-2" })],
    run: () => "unreachable",
    onError: ({ error }) => error.message,
  });
  const bot = httpDiscord({ commands: [refund] });

  expect((await bot.command("refund")).data.content).toBe("Another guard already added `order`");
});

test("explains missing stores, duplicate definitions and unregistered controls", async () => {
  const press = button({ id: "press", run: () => "ok" });
  const setup = (config: Partial<HttpConfig>) => () => createHandler({ publicKey, ...config });
  expect(setup({ components: [press] })).toThrow("Set `state`");
  expect(setup({ state: createMemoryStore(), components: [press, press] })).toThrow("Duplicate");
  expect(setup({ state: () => createMemoryStore(), resident: true })).toThrow("needs a store");
  const bot = httpDiscord({
    commands: [
      reply(async ({ make }) => ({ components: [ui.row(await make(press, { label: "Press" }))] })),
    ],
  });
  await bot.command("run");
  expect(bot.logged[0]?.error.message).toContain("Register press");
});

test("opens the store once per request, and only when something needs it", async () => {
  let opened = 0;
  const store = createMemoryStore();
  const press = button({ id: "press", run: () => "ok" });
  const bot = httpDiscord({
    components: [press],
    state() {
      opened++;
      return store;
    },
    commands: [
      command({ name: "plain", description: "Plain", run: () => "ok" }),
      reply(async ({ make }) => ({
        components: [
          ui.row(await make(press, { label: "One" }), await make(press, { label: "Two" })),
        ],
      })),
    ],
  });
  await bot.command("plain");
  expect(opened).toBe(0);
  await bot.command("run");
  expect(opened).toBe(1);
});

test("types state, values, fields and optional arguments", () => {
  const plain = button({ id: "plain", run: () => "ok" });
  const anywhere = guard(({ interaction }) => allow({ sentBy: interaction.id }));
  button({
    id: "guarded",
    guards: [anywhere, ({ interaction }) => allow({ clicked: interaction.message.id })],
    run: ({ guards }) => `${guards.clicked.length} ${guards.sentBy.length}`,
  });
  command({
    name: "guarded",
    description: "Guarded",
    guards: [anywhere],
    run: ({ guards }) => guards.sentBy,
  });
  defineModule({ guards: [anywhere] });
  const typed = button({ id: "typed", state: z.object({ id: z.number() }), run: () => "ok" });
  stringSelect({
    id: "select",
    value: z.enum(["a", "b"]),
    run({ values, state }) {
      const value: "a" | "b" | undefined = values[0];
      const none: undefined = state;
      return `${value} ${none}`;
    },
  });
  modal({
    id: "modal",
    title: "Modal",
    fields: { name: field.text("Name"), note: field.text("Note").optional() },
    run({ fields }) {
      const name: string = fields.name;
      // @ts-expect-error optional fields may be undefined
      const note: string = fields.note;
      return name + note;
    },
  });
  // @ts-expect-error a command has to return a reply
  command({ name: "silent", description: "Silent", run() {} });
  button({ id: "silent", run() {} });
  reply(async ({ make }) => {
    await make(plain);
    await make(typed, { label: "Go", state: { id: 1 }, shared: true });
    // @ts-expect-error the button needs state
    await make(typed, { label: "Go" });
    // @ts-expect-error a shared control has no owner
    await make(plain, { shared: true, ownerId: "1" });
    return "ok";
  });
});

test("a view can't open a modal after its click was deferred", async () => {
  const message = { id: "message", channel_id: "channel" } as APIMessage;
  const interaction = {
    id: "123",
    application_id: "456",
    token: "token",
    type: InteractionType.MessageComponent,
    data: { custom_id: "test:1", component_type: ComponentType.Button },
    message,
  } as APIMessageComponentInteraction;
  const modal = { title: "Rename", fields: { name: field.text("New name") } };
  const responders = [createResponder(interaction, fetch), createResponder(interaction, fetch)];
  const [quick, slow] = responders.map((responder) =>
    httpClick(interaction, message, "user", responder, async (reason) => reason),
  );
  await quick!.open(modal);
  expect(await (await responders[0]!.response).json()).toMatchObject({
    type: InteractionResponseType.Modal,
    data: { custom_id: "test:1", title: "Rename" },
  });
  responders[1]!.defer({ update: true });
  await expect(slow!.open(modal)).rejects.toThrow("took too long to open a modal");
});
