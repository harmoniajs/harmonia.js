import { expect, test } from "bun:test";
import { ComponentType, MessageFlags } from "discord.js";
import { button, ephemeral, guard, modal } from "../src/index.js";
import * as ui from "../src/ui.js";
import {
  deferred,
  deferredPrivately,
  deferredUpdate,
  deletedReply,
  edited,
  everyWay,
  followedUp,
  followedUpPrivately,
  gatewayDiscord,
  refundBot,
  replied,
  repliedPrivately,
} from "./gateway-discord.js";

test.each(everyWay)("a private reply to a public deferral replaces it (%s)", async (way) => {
  for (const reply of [
    ephemeral("Refunded"),
    { content: "Refunded", flags: MessageFlags.Ephemeral } as const,
  ]) {
    const { refund } = await refundBot(way, { defer: true, run: () => reply });

    expect(await refund()).toMatchObject([deferred, deletedReply, followedUpPrivately("Refunded")]);
  }
});

test.each(everyWay)("the fallback for that private reply is private too (%s)", async (way) => {
  const invalid = {
    toJSON() {
      throw new Error("An embed needs a title");
    },
  };
  const { refund } = await refundBot(way, {
    defer: true,
    run: () => ephemeral({ embeds: [invalid] }),
  });

  expect(await refund()).toMatchObject([
    deferred,
    deletedReply,
    followedUpPrivately("Something went wrong."),
  ]);
});

test.each(everyWay)("a private reply to a private deferral edits it (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    defer: true,
    ephemeral: true,
    run: () => ephemeral("Refunded"),
  });

  expect(await refund()).toMatchObject([deferredPrivately, edited("Refunded")]);
});

test.each(everyWay)(
  "a value returned after deferring by hand edits the reply (%s)",
  async (way) => {
    const { refund } = await refundBot(way, {
      async run({ interaction }) {
        await interaction.deferReply();
        return "Refunded";
      },
    });

    expect(await refund()).toMatchObject([deferred, edited("Refunded")]);
  },
);

test.each(everyWay)("a value returned after replying by hand follows up (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    async run({ interaction }) {
      await interaction.reply("Refunding...");
      return "Refunded";
    },
  });

  expect(await refund()).toMatchObject([replied("Refunding..."), followedUp("Refunded")]);
});

// The emoji is two characters long and would be cut in half at 2,000.
const start = "A".repeat(1999);
const end = "🎧 the end";
const long = start + end;

test.each(everyWay)("a long deferred reply continues in another message (%s)", async (way) => {
  const embeds = [{ title: "Receipt" }];
  const { refund } = await refundBot(way, { defer: true, run: () => ({ content: long, embeds }) });

  const [deferral, first, rest] = await refund();

  expect(deferral).toMatchObject(deferred);
  expect(first).toMatchObject({ ...edited(start), body: { content: start, embeds } });
  expect(rest).toMatchObject(followedUp(end));
  expect(rest?.body.allowed_mentions).toEqual({ parse: [] });
  expect(rest?.body.embeds).toBeUndefined();
});

test.each(everyWay)("a long private reply stays private to the end (%s)", async (way) => {
  const fromStart = await refundBot(way, { defer: true, ephemeral: true, run: () => long });
  const atTheEnd = await refundBot(way, { defer: true, run: () => ephemeral(long) });

  expect(await fromStart.refund()).toMatchObject([
    deferredPrivately,
    edited(start),
    followedUpPrivately(end),
  ]);
  expect(await atTheEnd.refund()).toMatchObject([
    deferred,
    deletedReply,
    followedUpPrivately(start),
    followedUpPrivately(end),
  ]);
});

test("a long update is as private as the message that the button is on", async () => {
  const read = button({ id: "read", update: true, defer: true, run: () => long });
  const bot = await gatewayDiscord({ modules: [{ components: [read] }] });
  const { custom_id } = await read.make({ label: "Read", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([
    deferredUpdate,
    edited(start),
    followedUp(end),
  ]);
  expect(await bot.click(custom_id, { flags: MessageFlags.Ephemeral })).toMatchObject([
    deferredUpdate,
    edited(start),
    followedUpPrivately(end),
  ]);
});

test.each(everyWay)("a long reply that isn't deferred is an error (%s)", async (way) => {
  const { bot, refund } = await refundBot(way, { run: () => long });

  expect(await refund()).toMatchObject([repliedPrivately("Something went wrong.")]);
  expect(bot.logged).toMatchObject([
    { error: { message: "Replies over 2,000 characters need `defer: true`" } },
  ]);
});

test("an update button that already replied follows up instead of updating", async () => {
  const confirm = button({
    id: "confirm",
    update: true,
    async run({ interaction }) {
      await interaction.reply("Confirming...");
      return "Confirmed";
    },
  });
  const bot = await gatewayDiscord({ modules: [{ components: [confirm] }] });
  const { custom_id } = await confirm.make({ label: "Confirm", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([
    replied("Confirming..."),
    followedUp("Confirmed"),
  ]);
});

const reply = "Return a reply, a modal or a view";

test.each(everyWay)("a handler that replied by itself can return that reply (%s)", async (way) => {
  const byReply = await refundBot(way, {
    run: ({ interaction }) => interaction.reply("Refunded"),
  });
  const byCallback = await refundBot(way, {
    run: ({ interaction }) => interaction.reply({ content: "Refunded", withResponse: true }),
  });
  const byEdit = await refundBot(way, {
    defer: true,
    run: ({ interaction }) => interaction.editReply("Refunded"),
  });

  expect(await byReply.refund()).toMatchObject([replied("Refunded")]);
  expect(await byCallback.refund()).toMatchObject([replied("Refunded")]);
  expect(await byEdit.refund()).toMatchObject([deferred, edited("Refunded")]);
});

test.each(everyWay)("returning a deferral isn't a reply (%s)", async (way) => {
  const { bot, refund } = await refundBot(way, {
    run: ({ interaction }) => interaction.deferReply(),
  });

  expect(await refund()).toMatchObject([deferred, edited("Something went wrong.")]);
  expect(bot.logged).toMatchObject([{ error: { message: reply } }]);
});

test.each(everyWay.filter((way) => way !== "button"))(
  "a command that returns nothing is an error (%s)",
  async (way) => {
    const { bot, refund } = await refundBot(way, { run() {} });

    expect(await refund()).toMatchObject([repliedPrivately("Something went wrong.")]);
    expect(bot.logged).toMatchObject([{ error: { message: reply } }]);
  },
);

test("a button that returns nothing leaves its message as it is", async () => {
  const quiet = [
    button({ id: "nothing", run() {} }),
    button({ id: "update", update: true, defer: true, run() {} }),
    button({ id: "by-hand", run: ({ interaction }) => interaction.deferUpdate() }),
  ];
  const bot = await gatewayDiscord({ modules: [{ components: quiet }] });

  for (const { make } of quiet) {
    const { custom_id } = await make({ label: "Seen", shared: true });
    expect(await bot.click(custom_id)).toMatchObject([deferredUpdate]);
  }
});

test("a deferred button that returns nothing is an error", async () => {
  const { bot, refund } = await refundBot("button", { defer: true, run() {} });

  expect(await refund()).toMatchObject([deferred, edited("Something went wrong.")]);
  expect(bot.logged).toMatchObject([{ error: { message: reply } }]);
});

test("a modal can return nothing only if it was opened from a message", async () => {
  const report = modal({ id: "report", title: "Report", fields: {}, run() {} });
  const bot = await gatewayDiscord({ modules: [{ components: [report] }] });
  const { custom_id } = await report.open({ shared: true });

  expect(await bot.submit(custom_id, {}, { fromMessage: true })).toMatchObject([deferredUpdate]);
  expect(await bot.submit(custom_id, {})).toMatchObject([
    repliedPrivately("Something went wrong."),
  ]);
});

test("after deferUpdate(), a returned value edits the message", async () => {
  const confirm = button({
    id: "confirm",
    async run({ interaction }) {
      await interaction.deferUpdate();
      return "Confirmed";
    },
  });
  const bot = await gatewayDiscord({ modules: [{ components: [confirm] }] });
  const { custom_id } = await confirm.make({ label: "Confirm", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([deferredUpdate, edited("Confirmed")]);
});

test("a private denial never edits the message that an update button is on", async () => {
  const guards = [guard(({ deny }) => deny(ephemeral("Members only")))];
  const join = button({ id: "join", update: true, guards, run: () => "unreachable" });
  const pay = button({ id: "pay", update: true, defer: true, guards, run: () => "unreachable" });
  const bot = await gatewayDiscord({ modules: [{ components: [join, pay] }] });
  const quick = await join.make({ label: "Join", shared: true });
  const slow = await pay.make({ label: "Pay", shared: true });

  expect(await bot.click(quick.custom_id)).toMatchObject([repliedPrivately("Members only")]);
  expect(await bot.click(slow.custom_id)).toMatchObject([repliedPrivately("Members only")]);
});

test("switching a message to Components V2 clears its content and embeds", async () => {
  const text = { type: ComponentType.TextDisplay, content: "Upgraded" } as const;
  const upgrade = button({ id: "upgrade", update: true, run: () => ui.message(text) });
  const bot = await gatewayDiscord({ modules: [{ components: [upgrade] }] });
  const { custom_id } = await upgrade.make({ label: "Upgrade", shared: true });

  const [update] = await bot.click(custom_id);
  expect(update?.body.data).toMatchObject({
    content: "",
    embeds: [],
    components: [text],
    flags: MessageFlags.IsComponentsV2,
  });
});
