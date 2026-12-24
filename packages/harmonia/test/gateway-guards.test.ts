import { expect, test } from "bun:test";
import { allow, button, command, deny, ephemeral, guard } from "../src/index.js";
import { row } from "../src/ui.js";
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
  let values: unknown;
  const { refund } = await refundBot(
    way,
    { guards: [adds({ order: "A-1" })], run: ({ guards }) => void (values = guards) },
    { guards: [adds({ server: "Shop" })] },
    { guards: [adds({ plan: "free" })] },
  );

  await refund();

  expect(values).toEqual({ order: "A-1" });
});

test.each(everyWay)("defer: true waits for the guards, then goes before run (%s)", async (way) => {
  const sent: Record<string, unknown[]> = {};
  const { bot, refund } = await refundBot(way, {
    defer: true,
    guards: [
      guard(() => {
        sent.guard = [...bot.calls];
        return allow();
      }),
    ],
    run() {
      sent.run = [...bot.calls];
      return "Refunded";
    },
  });

  expect(await refund()).toMatchObject([deferred, edited("Refunded")]);
  expect(sent).toMatchObject({ guard: [], run: [deferred] });
});

test.each(everyWay)("a private denial leaves nothing public with defer: true (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    defer: true,
    guards: [guard(() => deny(ephemeral("Staff only.")))],
    run: () => "unreachable",
  });

  expect(await refund()).toMatchObject([repliedPrivately("Staff only.")]);
});

test.each(everyWay)("a slow guard can defer by itself (%s)", async (way) => {
  const isStaff = guard(async ({ interaction }) => {
    await interaction.deferReply();
    return allow();
  });
  const { refund } = await refundBot(way, {
    defer: true,
    guards: [isStaff],
    run: () => "Refunded",
  });

  expect(await refund()).toMatchObject([deferred, edited("Refunded")]);
});

test.each(everyWay)("values from .and() and from several guards reach run (%s)", async (way) => {
  const order = guard(() => allow({ order: "A-1" })).and(({ guards, allow }) =>
    allow({ total: `${guards.order} costs $5` }),
  );
  const currency = guard(() => allow({ currency: "USD" }));
  const { refund } = await refundBot(way, {
    guards: [order, currency],
    run: ({ guards }) => `${guards.order}, ${guards.total}, ${guards.currency}`,
  });

  expect(await refund()).toMatchObject([replied("A-1, A-1 costs $5, USD")]);
});

test.each(everyWay)("a guard listed many times runs once per interaction (%s)", async (way) => {
  let checks = 0;
  const inServer = guard(() => {
    checks++;
    return allow({ server: "Shop" });
  });
  const isStaff = inServer.and(({ guards, allow }) => allow({ role: `${guards.server} staff` }));
  const isPremium = inServer.and(({ guards, allow }) =>
    allow({ plan: `${guards.server} premium` }),
  );
  const { refund } = await refundBot(
    way,
    {
      guards: [isStaff, isPremium],
      run: ({ guards }) => `${guards.server}, ${guards.role}, ${guards.plan}`,
    },
    { guards: [isStaff] },
    { guards: [inServer] },
  );

  expect(await refund()).toMatchObject([replied("Shop, Shop staff, Shop premium")]);
  expect(checks).toBe(1);

  await refund();
  expect(checks).toBe(2);
});

test.each(everyWay)("a guard's value can't replace what the handler has (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    guards: [guard(() => allow({ interaction: "Mine" }))],
    run: ({ interaction, guards }) => `${guards.interaction}, not ${interaction.user.id}`,
  });

  expect(await refund()).toMatchObject([replied("Mine, not 2")]);
});

test.each(everyWay)("two guards can't add the same name (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    guards: [guard(() => allow({ order: "A-1" })), guard(() => allow({ order: "B-2" }))],
    run: () => "unreachable",
    onError: ({ error }) => error.message,
  });

  expect(await refund()).toMatchObject([replied("Another guard already added `order`")]);
});

test("a denial can include a button that only this user can press", async () => {
  const signIn = button({ id: "sign-in", run: () => "Signed in" });
  const signedIn = guard(async ({ make, deny }) =>
    deny({
      content: "Sign in first.",
      components: [row(await make(signIn, { label: "Sign in" }))],
    }),
  );
  const refund = command({
    name: "refund",
    description: "Refund an order",
    guards: [signedIn],
    run: () => "unreachable",
  });
  const bot = await gatewayDiscord({ modules: [{ commands: [refund], components: [signIn] }] });

  await bot.command("refund");
  const { custom_id } = bot.calls[0]!.body.data.components[0].components[0];

  expect(await bot.click(custom_id, { user: "5" })).toMatchObject([
    repliedPrivately("This interaction belongs to someone else."),
  ]);
  expect(await bot.click(custom_id)).toMatchObject([replied("Signed in")]);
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
