import { expect, test } from "bun:test";
import { ComponentType, MessageFlags } from "discord.js";
import { button, ephemeral, guard } from "../src/index.js";
import * as ui from "../src/ui.js";
import {
  deferred,
  deferredPrivately,
  deferredUpdate,
  edited,
  everyWay,
  followedUp,
  followedUpPrivately,
  gatewayDiscord,
  refundBot,
  replied,
  repliedPrivately,
} from "./gateway-discord.js";

test.each(everyWay)("a private reply to a public deferral follows it (%s)", async (way) => {
  for (const reply of [
    ephemeral("Refunded"),
    { content: "Refunded", flags: MessageFlags.Ephemeral } as const,
  ]) {
    const { refund } = await refundBot(way, { defer: true, run: () => reply });

    expect(await refund()).toMatchObject([
      deferred,
      edited("Responded privately."),
      followedUpPrivately("Refunded"),
    ]);
  }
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
      await interaction.reply("Refunding…");
      return "Refunded";
    },
  });

  expect(await refund()).toMatchObject([replied("Refunding…"), followedUp("Refunded")]);
});

test("an update button that already replied follows up instead of updating", async () => {
  const confirm = button({
    id: "confirm",
    update: true,
    async run({ interaction }) {
      await interaction.reply("Confirming…");
      return "Confirmed";
    },
  });
  const bot = await gatewayDiscord({ modules: [{ components: [confirm] }] });
  const { custom_id } = await confirm.make({ label: "Confirm", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([
    replied("Confirming…"),
    followedUp("Confirmed"),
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
  expect(await bot.click(slow.custom_id)).toMatchObject([
    deferredUpdate,
    followedUpPrivately("Members only"),
  ]);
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
