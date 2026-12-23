import { expect, test } from "bun:test";
import { allow, command, deny, ephemeral, guard } from "../src/index.js";
import {
  deferred,
  edited,
  everyWay,
  gatewayDiscord,
  refundBot,
  replied,
  repliedPrivately,
} from "./gateway-discord.js";

const unpaid = guard(({ deny }) => deny("Not paid yet."));

test.each(everyWay)(
  "module guards run before the handler's own, each from left to right (%s)",
  async (way) => {
    const order: string[] = [];
    const check = (name: string) =>
      guard(async () => {
        await Promise.resolve();
        order.push(name);
        return allow();
      });
    const { refund } = await refundBot(
      way,
      { guards: [check("signed in"), check("owns order")], run: () => void order.push("run") },
      { guards: [check("in server"), check("is staff")] },
    );

    await refund();

    expect(order).toEqual(["in server", "is staff", "signed in", "owns order", "run"]);
  },
);

test.each(everyWay)(
  "a guard's denial is the reply, and nothing after it runs (%s)",
  async (way) => {
    const after: string[] = [];
    const audit = guard(() => {
      after.push("guard");
      return allow();
    });
    const { refund } = await refundBot(way, {
      guards: [unpaid, audit],
      run: () => void after.push("run"),
    });

    expect(await refund()).toMatchObject([replied("Not paid yet.")]);
    expect(after).toEqual([]);
  },
);

test.each(everyWay)("a module guard's denial stops the handler's guards (%s)", async (way) => {
  let audits = 0;
  const audit = guard(() => {
    audits++;
    return allow();
  });
  const { refund } = await refundBot(
    way,
    { guards: [audit], run: () => "Refunded" },
    { guards: [unpaid] },
  );

  expect(await refund()).toMatchObject([replied("Not paid yet.")]);
  expect(audits).toBe(0);
});

test.each(everyWay)("defer: true acknowledges before any guard runs (%s)", async (way) => {
  let sentBeforeGuard: unknown[] = [];
  const look = guard(() => {
    sentBeforeGuard = [...bot.calls];
    return deny("Not paid yet.");
  });
  const { bot, refund } = await refundBot(way, {
    defer: true,
    guards: [look],
    run: () => "Refunded",
  });

  expect(await refund()).toMatchObject([deferred, edited("Not paid yet.")]);
  expect(sentBeforeGuard).toMatchObject([deferred]);
});

test.each(everyWay)("values from .and() and from several guards reach run (%s)", async (way) => {
  const order = guard(() => allow({ order: "A-1" })).and(({ order, allow }) =>
    allow({ total: `${order} costs $5` }),
  );
  const currency = guard(() => allow({ currency: "USD" }));
  const { refund } = await refundBot(way, {
    guards: [order, currency],
    run: ({ order, total, currency }) => `${order}, ${total}, ${currency}`,
  });

  expect(await refund()).toMatchObject([replied("A-1, A-1 costs $5, USD")]);
});

test("either side of .and() can deny, and the first denial wins", async () => {
  const staffAndOwner = guard(({ interaction, allow, deny }) =>
    interaction.user.id === "5" ? allow() : deny(ephemeral("Staff only.")),
  ).and(({ deny }) => deny(ephemeral("Owner only.")));
  const purge = command({
    name: "purge",
    description: "Delete messages",
    guards: [staffAndOwner],
    run: () => "Purged",
  });
  const bot = await gatewayDiscord({ modules: [{ commands: [purge] }] });

  expect(await bot.command("purge")).toMatchObject([repliedPrivately("Staff only.")]);
  expect(await bot.command("purge", { user: "5" })).toMatchObject([
    repliedPrivately("Owner only."),
  ]);
});
