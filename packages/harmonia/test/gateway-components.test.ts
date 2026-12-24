import { afterEach, expect, setSystemTime, test } from "bun:test";
import { ComponentType } from "discord.js";
import { z } from "zod";
import { allow, button, command, deny, field, guard, modal } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import * as ui from "../src/ui.js";
import {
  deferred,
  deferredUpdate,
  edited,
  gatewayDiscord,
  replied,
  repliedPrivately,
  updated,
} from "./gateway-discord.js";

afterEach(() => {
  setSystemTime();
});

const gone = repliedPrivately("This interaction is no longer available.");
const notYours = repliedPrivately("This interaction belongs to someone else.");

const feedbackModal = () =>
  modal({
    id: "feedback",
    title: "Feedback",
    state: z.object({ topic: z.string() }),
    fields: {
      details: field.paragraph("Details", { customId: "body" }),
      email: field.text("Email").optional(),
    },
    run: ({ state, fields }) => `${state.topic}: ${fields.details} (${typeof fields.email})`,
  });

test("a modal opened from a command receives its state and fields", async () => {
  const feedback = feedbackModal();
  const open = command({
    name: "feedback",
    description: "Send feedback",
    run: ({ open }) => open(feedback, { state: { topic: "Docs" } }),
  });
  const bot = await gatewayDiscord({ modules: [{ commands: [open], components: [feedback] }] });

  const opened = await bot.command("feedback");
  expect(opened).toMatchObject([{ body: { type: 9, data: { title: "Feedback" } } }]);
  const id = opened[0]?.body.data.custom_id;

  expect(await bot.submit(id, { body: "Nice", email: "" })).toMatchObject([
    replied("Docs: Nice (undefined)"),
  ]);
  expect(await bot.submit(id, { body: "Nice", email: "a@b.c" })).toMatchObject([
    replied("Docs: Nice (string)"),
  ]);
  expect(await bot.submit(id, { body: "Nice", email: "" }, { user: "3" })).toMatchObject([
    notYours,
  ]);
});

test("a modal opened from a button gets the state that the button saved", async () => {
  const feedback = feedbackModal();
  const report = button({
    id: "report",
    state: z.object({ topic: z.string() }),
    run: ({ open, state }) => open(feedback, { state }),
  });
  const bot = await gatewayDiscord({ modules: [{ components: [report, feedback] }] });
  const { custom_id } = await report.make({
    label: "Report",
    shared: true,
    state: { topic: "Bugs" },
  });

  const opened = await bot.click(custom_id);
  const submitted = await bot.submit(opened[0]?.body.data.custom_id, {
    body: "It broke",
    email: "",
  });

  expect(submitted).toMatchObject([replied("Bugs: It broke (undefined)")]);
});

test("only the owner can use a button, unless it's shared", async () => {
  const vote = button({ id: "vote", run: ({ interaction }) => `Vote by ${interaction.user.id}` });
  const poll = command({
    name: "poll",
    description: "Start a poll",
    run: async ({ make }) => ({ components: [ui.row(await make(vote, { label: "Vote" }))] }),
  });
  const bot = await gatewayDiscord({ modules: [{ commands: [poll], components: [vote] }] });
  const sent = await bot.command("poll", { user: "5" });
  const own = sent[0]?.body.data.components[0].components[0].custom_id;
  const { custom_id: shared } = await vote.make({ label: "Vote", shared: true });

  expect(await bot.click(own, { user: "6" })).toMatchObject([notYours]);
  expect(await bot.click(own, { user: "5" })).toMatchObject([replied("Vote by 5")]);
  expect(await bot.click(shared, { user: "6" })).toMatchObject([replied("Vote by 6")]);
});

test("a one-use button is used up only by a click that its guards allow", async () => {
  let open = false;
  const claim = button({
    id: "claim",
    consume: "once",
    guards: [guard(() => (open ? allow() : deny("Not yet.")))],
    run: () => "Claimed",
  });
  const bot = await gatewayDiscord({ modules: [{ components: [claim] }] });
  const { custom_id } = await claim.make({ label: "Claim", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([replied("Not yet.")]);
  open = true;
  await Promise.all([bot.click(custom_id), bot.click(custom_id)]);

  const race = bot.calls.slice(1);
  race.sort((a, b) => a.body.data.content.localeCompare(b.body.data.content));
  expect(race).toMatchObject([replied("Claimed"), gone]);
});

test("a button stops working when its lifetime ends", async () => {
  const vote = button({ id: "vote", lifetime: "1m", run: () => "Voted" });
  const bot = await gatewayDiscord({ modules: [{ components: [vote] }] });
  setSystemTime(new Date("2026-01-01T00:00:00Z"));
  const { custom_id } = await vote.make({ label: "Vote", shared: true });

  setSystemTime(new Date("2026-01-01T00:00:59Z"));
  expect(await bot.click(custom_id)).toMatchObject([replied("Voted")]);
  setSystemTime(new Date("2026-01-01T00:01:01Z"));
  expect(await bot.click(custom_id)).toMatchObject([gone]);
});

test("a button that was never saved, or is no longer registered, is unavailable", async () => {
  const state = createMemoryStore();
  const retired = button({ id: "retired", run: () => "ran" });
  await gatewayDiscord({ state, modules: [{ components: [retired] }] });
  const { custom_id } = await retired.make({ label: "Old", shared: true });
  const bot = await gatewayDiscord({ state, modules: [] });

  expect(await bot.click(custom_id)).toMatchObject([gone]);
  expect(await bot.click(`h:${"0".repeat(32)}`)).toMatchObject([gone]);
});

test("a saved button can't be used as another kind of component", async () => {
  const vote = button({ id: "vote", run: () => "Voted" });
  const bot = await gatewayDiscord({ modules: [{ components: [vote] }] });
  const { custom_id } = await vote.make({ label: "Vote", shared: true });

  expect(await bot.click(custom_id, { type: ComponentType.UserSelect, values: [] })).toMatchObject([
    gone,
  ]);
  expect(await bot.submit(custom_id, {})).toMatchObject([gone]);
});

test("a malformed record is logged and unavailable", async () => {
  const state = createMemoryStore();
  const bot = await gatewayDiscord({ state, modules: [] });

  for (const malformed of ["not json", '{"definitionId":"vote","shared":false}']) {
    state.get = async () => malformed;
    expect(await bot.click(`h:${"0".repeat(32)}`)).toMatchObject([gone]);
  }
  expect(bot.logged).toHaveLength(2);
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
  const old = await gatewayDiscord({ state, modules: [{ components: [before] }] });
  const { custom_id } = await before.make({ label: "Ship", shared: true, state: { order: "7" } });
  const bot = await gatewayDiscord({
    state,
    modules: [{ components: [after], onError: () => "unreachable" }],
  });

  expect(await bot.click(custom_id)).toMatchObject([gone]);
  expect(bot.logged).toMatchObject([{ handler: "ship" }]);
  expect(bot.logged[0]?.error.message).toContain("orderId");

  expect(await old.click(custom_id)).toMatchObject([deferred, edited("Shipped 7")]);
});

test("custom IDs that aren't Harmonia's are left for other listeners", async () => {
  const bot = await gatewayDiscord({ modules: [] });

  for (const id of ["confirm", "h:short", `h:${"0".repeat(32)}:page`]) {
    expect(await bot.click(id)).toEqual([]);
    expect(await bot.submit(id, {})).toEqual([]);
  }
});

test("update: true edits the clicked message, after deferring if asked", async () => {
  const confirm = button({ id: "confirm", update: true, run: () => "Confirmed" });
  const charge = button({ id: "charge", update: true, defer: true, run: () => "Charged" });
  const bot = await gatewayDiscord({ modules: [{ components: [confirm, charge] }] });
  const quick = await confirm.make({ label: "Confirm", shared: true });
  const slow = await charge.make({ label: "Charge", shared: true });

  expect(await bot.click(quick.custom_id)).toMatchObject([updated("Confirmed")]);
  expect(await bot.click(slow.custom_id)).toMatchObject([deferredUpdate, edited("Charged")]);
});

test("update: true lets a modal edit the message it was opened from", async () => {
  const about = { title: "Rename", update: true, fields: { name: field.text("Name") } };
  const run = ({ fields }: { fields: { name: string } }) => `Called ${fields.name}`;
  const rename = modal({ ...about, id: "rename", run });
  const lookup = modal({ ...about, id: "lookup", defer: true, run });
  const bot = await gatewayDiscord({ modules: [{ components: [rename, lookup] }] });
  const quick = await rename.open({ shared: true });
  const slow = await lookup.open({ shared: true });
  const answers = { name: "Max" };
  const under = { fromMessage: true };

  expect(await bot.submit(quick.custom_id, answers, under)).toMatchObject([updated("Called Max")]);
  expect(await bot.submit(slow.custom_id, answers, under)).toMatchObject([
    deferredUpdate,
    edited("Called Max"),
  ]);
  // A command has no message, so its modal replies.
  expect(await bot.submit(quick.custom_id, answers)).toMatchObject([replied("Called Max")]);
});
