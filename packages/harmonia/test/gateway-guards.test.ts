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
  "the app's guards run first, then the module's, then the handler's (%s)",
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
      { guards: [check("not banned"), check("not limited")] },
    );

    await refund();

    expect(order).toEqual([
      "not banned",
      "not limited",
      "in server",
      "is staff",
      "signed in",
      "owns order",
      "run",
    ]);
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

for (const level of ["app", "module"] as const) {
  test.each(everyWay)(`a denial by the ${level} stops the guards after it (%s)`, async (way) => {
    let audits = 0;
    const audit = guard(() => {
      audits++;
      return allow();
    });
    const { refund } = await refundBot(
      way,
      { guards: [audit], run: () => "Refunded" },
      { guards: level === "module" ? [unpaid] : [audit] },
      { guards: level === "app" ? [unpaid] : [] },
    );

    expect(await refund()).toMatchObject([replied("Not paid yet.")]);
    expect(audits).toBe(0);
  });
}

test.each(everyWay)("run only gets values from the handler's own guards (%s)", async (way) => {
  const adds = (values: object) => guard(() => allow(values));
  let names: string[] = [];
  const { refund } = await refundBot(
    way,
    { guards: [adds({ order: "A-1" })], run: (context) => void (names = Object.keys(context)) },
    { guards: [adds({ server: "Shop" })] },
    { guards: [adds({ plan: "free" })] },
  );

  await refund();

  expect(names).toContain("order");
  expect(names).not.toContain("server");
  expect(names).not.toContain("plan");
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

test.each(everyWay)("a guard listed many times runs once per interaction (%s)", async (way) => {
  let checks = 0;
  const inServer = guard(() => {
    checks++;
    return allow({ server: "Shop" });
  });
  const isStaff = inServer.and(({ server, allow }) => allow({ role: `${server} staff` }));
  const isPremium = inServer.and(({ server, allow }) => allow({ plan: `${server} premium` }));
  const { refund } = await refundBot(
    way,
    {
      guards: [isStaff, isPremium],
      run: ({ server, role, plan }) => `${server}, ${role}, ${plan}`,
    },
    { guards: [isStaff] },
    { guards: [inServer] },
  );

  expect(await refund()).toMatchObject([replied("Shop, Shop staff, Shop premium")]);
  expect(checks).toBe(1);

  await refund();
  expect(checks).toBe(2);
});

test.each(everyWay)("a guard can't replace a value that's already there (%s)", async (way) => {
  const adds = (values: object) => guard(() => allow(values));
  const order = adds({ order: "A-1" });
  const handler = {
    run: () => "unreachable",
    onError: ({ error }: { error: Error }) => error.message,
  };
  const own = await refundBot(way, { ...handler, guards: [adds({ interaction: "mine" })] });
  const other = await refundBot(way, { ...handler, guards: [order, adds({ order: "B-2" })] });

  expect(await own.refund()).toMatchObject([
    replied("A guard added `interaction`, but the handler already has one"),
  ]);
  expect(await other.refund()).toMatchObject([
    replied("A guard added `order`, but the handler already has one"),
  ]);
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
