import { expect, spyOn, test } from "bun:test";
import { ComponentType } from "discord.js";
import { z } from "zod";
import { button, command, guard, modal, option, stringSelect } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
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

const outage = new Error("Payments are down");
const fail = (): never => {
  throw outage;
};
const wentWrong = "Something went wrong.";
/** Discord only opens a modal as the first response, so this can't be sent after deferring. */
const tooLate = { custom_id: "appeal", title: "Appeal", components: [] };

test.each(everyWay)(
  "an error goes to the handler's onError, then the module's, then the app's (%s)",
  async (way) => {
    const seen: unknown[] = [];
    const pass = (level: string) => (context: { error: Error }) => {
      seen.push([level, context.error]);
    };
    const { refund } = await refundBot(
      way,
      { run: fail, onError: pass("handler") },
      { onError: pass("module") },
      {
        onError(context) {
          pass("app")(context);
          return "Try again later.";
        },
      },
    );

    expect(await refund()).toMatchObject([replied("Try again later.")]);
    expect(seen).toEqual([
      ["handler", outage],
      ["module", outage],
      ["app", outage],
    ]);
  },
);

test.each(everyWay)("the first onError that replies stops the others (%s)", async (way) => {
  let asked = 0;
  const other = () => {
    asked++;
    return "unreachable";
  };
  const { refund } = await refundBot(
    way,
    { run: fail, onError: () => "Refund failed." },
    { onError: other },
    { onError: other },
  );

  expect(await refund()).toMatchObject([replied("Refund failed.")]);
  expect(asked).toBe(0);
});

test.each(everyWay)(
  "an error from a guard takes the same path as one from run (%s)",
  async (way) => {
    const { refund } = await refundBot(
      way,
      { guards: [guard(fail)], run: () => "Refunded", onError() {} },
      { onError: ({ error }) => error.message },
    );

    expect(await refund()).toMatchObject([replied("Payments are down")]);
  },
);

test.each(everyWay)("an error is logged once, before any onError runs (%s)", async (way) => {
  const before: unknown[] = [];
  const { bot, refund } = await refundBot(way, {
    run: fail,
    onError() {
      before.push(...bot.logged);
      return "Refund failed.";
    },
  });

  expect(await refund()).toMatchObject([replied("Refund failed.")]);
  expect(before).toMatchObject([{ error: outage, handler: "refund" }]);
  expect(bot.logged).toEqual(before as typeof bot.logged);
});

test.each(everyWay)(
  "an error nothing handles is logged and answered privately (%s)",
  async (way) => {
    const { bot, refund } = await refundBot(way, { run: fail });

    expect(await refund()).toMatchObject([repliedPrivately(wentWrong)]);
    expect(bot.logged).toMatchObject([{ error: outage }]);
  },
);

test.each(everyWay)("an onError that throws passes the original error on (%s)", async (way) => {
  const bug = new Error("Bug in onError");
  const { bot, refund } = await refundBot(
    way,
    {
      run: fail,
      onError: () => {
        throw bug;
      },
    },
    { onError: ({ error }) => error.message },
  );

  expect(await refund()).toMatchObject([replied("Payments are down")]);
  expect(bot.logged.map(({ error }) => error.message)).toEqual([outage.message, bug.message]);
});

test.each(everyWay)("a thrown value that isn't an error is wrapped once (%s)", async (way) => {
  const seen: Error[] = [];
  const { refund } = await refundBot(
    way,
    {
      run() {
        throw "quota exceeded";
      },
      onError: ({ error }) => void seen.push(error),
    },
    {
      onError({ error }) {
        seen.push(error);
        return error.message;
      },
    },
  );

  expect(await refund()).toMatchObject([replied("quota exceeded")]);
  expect(seen[0]).toMatchObject({ message: "quota exceeded", cause: "quota exceeded" });
  expect(seen[1]).toBe(seen[0]);
});

test.each(everyWay)("an onError that replies by hand has handled the error (%s)", async (way) => {
  const { refund } = await refundBot(
    way,
    {
      run: fail,
      async onError({ interaction }) {
        await interaction.reply("Ask support.");
      },
    },
    { onError: () => "unreachable" },
  );

  expect(await refund()).toMatchObject([replied("Ask support.")]);
});

test.each(everyWay)(
  "after deferring, an onError that edits the reply has handled the error (%s)",
  async (way) => {
    let asked = 0;
    const { refund } = await refundBot(
      way,
      {
        defer: true,
        run: fail,
        async onError({ interaction }) {
          await interaction.editReply("Ask support.");
        },
      },
      { onError: () => void asked++ },
    );

    expect(await refund()).toMatchObject([deferred, edited("Ask support.")]);
    expect(asked).toBe(0);
  },
);

for (const level of ["handler", "module", "app"] as const) {
  test.each(everyWay)(
    `with ephemeral: true, a reply from the ${level}'s onError is private (%s)`,
    async (way) => {
      const at = (name: string) => (name === level ? () => "Refund failed." : undefined);
      const { refund } = await refundBot(
        way,
        { ephemeral: true, run: fail, onError: at("handler") },
        { onError: at("module") },
        { onError: at("app") },
      );

      expect(await refund()).toMatchObject([repliedPrivately("Refund failed.")]);
    },
  );
}

// These errors happen before `run`, so only module and app see them.
test("with ephemeral: true, the reply to a missing option is private", async () => {
  const search = command({
    name: "search",
    description: "Search orders",
    ephemeral: true,
    options: { query: option.string("Query") },
    run: ({ options }) => options.query,
  });
  const bot = await gatewayDiscord({
    modules: [{ commands: [search], onError: () => "Search failed." }],
  });

  expect(await bot.command("search")).toMatchObject([repliedPrivately("Search failed.")]);
});

test("with ephemeral: true, the reply to a rejected pick is private", async () => {
  const sizes = stringSelect({
    id: "sizes",
    ephemeral: true,
    value: z.enum(["small", "large"]),
    run: ({ values }) => values.join(),
  });
  const bot = await gatewayDiscord({
    modules: [{ components: [sizes], onError: () => "Pick again." }],
  });
  const { custom_id } = await sizes.make({
    shared: true,
    options: [{ label: "Small", value: "small" }],
  });

  const picked = await bot.click(custom_id, {
    type: ComponentType.StringSelect,
    values: ["huge"],
  });

  expect(picked).toMatchObject([repliedPrivately("Pick again.")]);
});

test.each(everyWay)("an onError can return the reply it edited itself (%s)", async (way) => {
  let asked = 0;
  const { refund } = await refundBot(
    way,
    {
      defer: true,
      async run({ interaction }) {
        await interaction.editReply("Refunding...");
        throw outage;
      },
      onError: ({ interaction }) => interaction.editReply("Refund failed."),
    },
    { onError: () => void asked++ },
  );

  expect(await refund()).toMatchObject([
    deferred,
    edited("Refunding..."),
    edited("Refund failed."),
  ]);
  expect(asked).toBe(0);
});

test.each(everyWay)("after deferring, a silent onError passes the error on (%s)", async (way) => {
  const { refund } = await refundBot(
    way,
    { defer: true, run: fail, onError() {} },
    { onError: () => "Refund failed." },
  );

  expect(await refund()).toMatchObject([deferred, edited("Refund failed.")]);
});

test.each(everyWay)("the fallback takes the place of a deferral (%s)", async (way) => {
  const inPublic = await refundBot(way, { defer: true, run: fail });
  const inPrivate = await refundBot(way, { defer: true, ephemeral: true, run: fail });

  expect(await inPublic.refund()).toMatchObject([deferred, edited(wentWrong)]);
  expect(await inPrivate.refund()).toMatchObject([deferredPrivately, edited(wentWrong)]);
});

test.each(everyWay)("the fallback never replaces what a handler sent (%s)", async (way) => {
  const { refund } = await refundBot(way, {
    defer: true,
    async run({ interaction }) {
      await interaction.editReply("Refunding...");
      throw outage;
    },
  });

  expect(await refund()).toMatchObject([
    deferred,
    edited("Refunding..."),
    followedUpPrivately(wentWrong),
  ]);
});

test.each(everyWay)("a reply that can't be sent skips every onError (%s)", async (way) => {
  let asked = 0;
  const onError = () => void asked++;
  const { bot, refund } = await refundBot(
    way,
    { defer: true, run: () => tooLate, onError },
    { onError },
  );

  expect(await refund()).toMatchObject([deferred, edited(wentWrong)]);
  expect(bot.logged).toMatchObject([{ error: { code: "InteractionAlreadyReplied" } }]);
  expect(asked).toBe(0);
});

test.each(everyWay)(
  "an onError whose reply can't be sent passes the error on (%s)",
  async (way) => {
    const { bot, refund } = await refundBot(
      way,
      { defer: true, run: fail, onError: () => tooLate },
      { onError: ({ error }) => error.message },
    );

    expect(await refund()).toMatchObject([deferred, edited("Payments are down")]);
    expect(bot.logged).toMatchObject([
      { error: outage },
      { error: { code: "InteractionAlreadyReplied" } },
    ]);
  },
);

test("an error never overwrites the message that an update button is on", async () => {
  const confirm = button({ id: "confirm", update: true, run: fail });
  const charge = button({ id: "charge", update: true, defer: true, run: fail });
  const bot = await gatewayDiscord({ modules: [{ components: [confirm, charge] }] });
  const quick = await confirm.make({ label: "Confirm", shared: true });
  const slow = await charge.make({ label: "Charge", shared: true });

  expect(await bot.click(quick.custom_id)).toMatchObject([repliedPrivately(wentWrong)]);
  expect(await bot.click(slow.custom_id)).toMatchObject([
    deferredUpdate,
    followedUpPrivately(wentWrong),
  ]);
});

test("a reply from onError follows up on an update button's message", async () => {
  const charge = button({
    id: "charge",
    update: true,
    defer: true,
    run: fail,
    onError: () => "Not charged.",
  });
  const bot = await gatewayDiscord({ modules: [{ components: [charge] }] });
  const { custom_id } = await charge.make({ label: "Charge", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([deferredUpdate, followedUp("Not charged.")]);
});

test("when saved data can't be loaded, only the app's onError runs", async () => {
  const state = createMemoryStore();
  const { get } = state;
  const unreachable = () => "unreachable";
  const refund = button({ id: "refund", run: () => "Refunded", onError: unreachable });
  const appeal = modal({
    id: "appeal",
    title: "Appeal",
    fields: {},
    run: () => "Sent",
    onError: unreachable,
  });
  const bot = await gatewayDiscord({
    state,
    modules: [{ components: [refund, appeal], onError: unreachable }],
    onError: ({ error, module }) => `${error.message} (${module})`,
  });
  const clicked = await refund.make({ label: "Refund", shared: true });
  const opened = await appeal.open({ shared: true });

  state.get = fail;
  const answer = replied("Payments are down (undefined)");
  expect(await bot.click(clicked.custom_id)).toMatchObject([answer]);
  expect(await bot.submit(opened.custom_id, {})).toMatchObject([answer]);

  state.get = get;
  expect(await bot.click(clicked.custom_id)).toMatchObject([replied("Refunded")]);
});

test("without an onError, a click that can't be loaded is logged and answered privately", async () => {
  const bot = await gatewayDiscord({
    state: { ...createMemoryStore(), get: fail },
    modules: [],
  });

  expect(await bot.click(`h:${"0".repeat(32)}`)).toMatchObject([repliedPrivately(wentWrong)]);
  expect(bot.logged).toMatchObject([{ error: outage }]);
});

test("a one-use button that can't be used up doesn't run", async () => {
  const refund = button({
    id: "refund",
    consume: "once",
    run: () => "Refunded",
    onError: ({ error }) => error.message,
  });
  const bot = await gatewayDiscord({
    state: { ...createMemoryStore(), take: fail },
    modules: [{ components: [refund] }],
  });
  const { custom_id } = await refund.make({ label: "Refund", shared: true });

  expect(await bot.click(custom_id)).toMatchObject([replied("Payments are down")]);
});

test("without a logger, an error is printed in full", async () => {
  const refund = command({ name: "refund", description: "Refund an order", run: fail });
  const bot = await gatewayDiscord({
    logger: undefined,
    modules: [{ name: "payments", commands: [refund] }],
  });
  const print = spyOn(console, "error").mockImplementation(() => {});

  try {
    await bot.command("refund");
    expect(print.mock.calls).toEqual([
      [
        "[payments] interaction failed",
        { error: outage, handler: "refund", interactionId: expect.any(String) },
      ],
    ]);
  } finally {
    print.mockRestore();
  }
});

test("a logger that throws can't stop a reply", async () => {
  const refund = command({ name: "refund", description: "Refund an order", run: fail });
  const bot = await gatewayDiscord({
    logger: () => {
      throw new Error("Bug in logger");
    },
    modules: [{ commands: [refund], onError: ({ error }) => error.message }],
  });
  const print = spyOn(console, "error").mockImplementation(() => {});

  try {
    expect(await bot.command("refund")).toMatchObject([replied("Payments are down")]);
    expect(print).toHaveBeenCalledWith("[harmonia] logger failed", expect.anything());
  } finally {
    print.mockRestore();
  }
});
