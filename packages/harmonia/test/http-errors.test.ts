import { expect, spyOn, test } from "bun:test";
import {
  button,
  command,
  messageCommand,
  modal,
  userCommand,
  type HttpConfig,
  type HttpEnv,
  type HttpModule,
} from "../src/http.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { row } from "../src/ui.js";
import { httpDiscord } from "./http-discord.js";

const outage = new Error("Payments are down");
const fail = (): never => {
  throw outage;
};
const appeal = { custom_id: "appeal", title: "Appeal", components: [] };

const replied = (content: string) => ({ type: 4, data: { content } });
const repliedPrivately = (content: string) => ({ type: 4, data: { content, flags: 64 } });

interface Handler {
  guards?: (() => never)[];
  defer?: boolean;
  ephemeral?: boolean;
  onError?: (context: { error: Error }) => any;
  run(): any;
}

type Way = "slash command" | "user command" | "message command" | "button";

const everyWay: Way[] = ["slash command", "user command", "message command", "button"];

/** A bot with one `refund` handler, which `refund()` reaches in the given way. */
async function refundBot(
  way: Way,
  handler: Handler,
  module: Pick<HttpModule, "name" | "onError"> = {},
  config: Pick<HttpConfig, "onError" | "logger"> = {},
) {
  const refundButton = button({ id: "refund", ...handler });
  const show = command({
    name: "show",
    description: "Show the refund button",
    run: async ({ make }) => ({ components: [row(await make(refundButton, { label: "Refund" }))] }),
  });
  const bot = httpDiscord({
    ...config,
    state: createMemoryStore(),
    commands: [show],
    modules: [
      {
        ...module,
        components: [refundButton],
        commands: [
          command({ name: "refund", description: "Refund an order", ...handler }),
          userCommand({ name: "refund", ...handler }),
          messageCommand({ name: "refund", ...handler }),
        ],
      },
    ],
  });
  const { data } = await bot.command("show");
  const { custom_id } = data.components[0].components[0];
  const user = { id: "owner" };
  const target = { name: "refund", target_id: "7" };
  const ways = {
    "slash command": () => bot.command("refund"),
    "user command": () =>
      bot.send({ type: 2, user, data: { ...target, type: 2, resolved: { users: { 7: {} } } } }),
    "message command": () =>
      bot.send({ type: 2, user, data: { ...target, type: 3, resolved: { messages: { 7: {} } } } }),
    button: () => bot.click(custom_id),
  };

  return { bot, refund: ways[way] };
}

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

    expect(await refund()).toMatchObject(replied("Try again later."));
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

  expect(await refund()).toMatchObject(replied("Refund failed."));
  expect(asked).toBe(0);
});

test.each(everyWay)(
  "an error from a guard takes the same path as one from run (%s)",
  async (way) => {
    const { refund } = await refundBot(
      way,
      { guards: [fail], run: () => "Refunded", onError() {} },
      { onError: ({ error }) => error.message },
    );

    expect(await refund()).toMatchObject(replied("Payments are down"));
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

  expect(await refund()).toMatchObject(replied("Refund failed."));
  expect(before).toEqual([{ error: outage, handler: "refund", interactionId: "123" }]);
  expect(bot.logged).toEqual(before as typeof bot.logged);
});

test.each(everyWay)(
  "an error nothing handles is logged and answered privately (%s)",
  async (way) => {
    const { bot, refund } = await refundBot(way, { run: fail });

    expect(await refund()).toMatchObject(repliedPrivately("Something went wrong."));
    expect(bot.logged).toMatchObject([{ error: outage }]);
  },
);

test("an onError that throws passes the original error on", async () => {
  const bug = new Error("Bug in onError");
  const { bot, refund } = await refundBot(
    "slash command",
    {
      run: fail,
      onError() {
        throw bug;
      },
    },
    { onError: ({ error }) => error.message },
  );

  expect(await refund()).toMatchObject(replied("Payments are down"));
  expect(bot.logged.map(({ error }) => error.message)).toEqual([outage.message, bug.message]);
});

test("a thrown value that isn't an error is wrapped once", async () => {
  const seen: Error[] = [];
  const { bot, refund } = await refundBot(
    "slash command",
    {
      run() {
        throw "quota exceeded";
      },
      onError: ({ error }) => void seen.push(error),
    },
    { onError: ({ error }) => error.message },
  );

  expect(await refund()).toMatchObject(replied("quota exceeded"));
  expect(seen[0]).toMatchObject({ message: "quota exceeded", cause: "quota exceeded" });
  expect(bot.logged[0]?.error).toBe(seen[0]!);
});

for (const level of ["handler", "module", "app"] as const) {
  test(`with ephemeral: true, a reply from the ${level}'s onError is private`, async () => {
    const at = (name: string) => (name === level ? () => "Refund failed." : undefined);
    const { refund } = await refundBot(
      "slash command",
      { ephemeral: true, run: fail, onError: at("handler") },
      { onError: at("module") },
      { onError: at("app") },
    );

    expect(await refund()).toMatchObject(repliedPrivately("Refund failed."));
  });
}

test("a module's onError gets the environment, the interaction and the module", async () => {
  const seen: unknown[] = [];
  const refund = command({ name: "refund", description: "Refund an order", run: fail });
  const payments: HttpModule = {
    commands: [refund],
    onError: ({ env, interaction, module }) => void seen.push(env, interaction.id, module),
  };
  const env = { key: "eu" } as HttpEnv;
  await httpDiscord({ modules: [payments] }, env).command("refund");

  expect(seen).toEqual([env, "123", payments]);
});

test("an onError can open a modal", async () => {
  const { refund } = await refundBot("button", { run: fail }, { onError: () => appeal });

  expect(await refund()).toEqual({ type: 9, data: appeal });
});

test("after deferring, the reply from onError edits the message", async () => {
  const { bot, refund } = await refundBot(
    "slash command",
    { defer: true, run: fail, onError() {} },
    { onError: () => "Refund failed." },
  );

  expect(await refund()).toMatchObject({ type: 5 });
  expect(bot.calls).toMatchObject([{ method: "PATCH", body: { content: "Refund failed." } }]);
});

test.each(everyWay)("the fallback takes the place of a deferral (%s)", async (way) => {
  const { bot, refund } = await refundBot(way, { defer: true, run: fail });

  expect(await refund()).toMatchObject({ type: 5 });
  expect(bot.calls).toMatchObject([
    { method: "PATCH", body: { content: "Something went wrong." } },
  ]);
});

test("an onError whose reply can't be sent passes the error on", async () => {
  const { bot, refund } = await refundBot(
    "slash command",
    // Discord only opens a modal as the first response.
    { defer: true, run: fail, onError: () => appeal },
    { onError: ({ error }) => error.message },
  );

  expect(await refund()).toMatchObject({ type: 5 });
  expect(bot.calls).toMatchObject([{ method: "PATCH", body: { content: "Payments are down" } }]);
  expect(bot.logged).toMatchObject([
    { error: outage },
    { error: { message: expect.stringContaining("Open a modal") } },
  ]);
});

test("a reply that can't be sent skips every onError", async () => {
  let asked = 0;
  const onError = () => void asked++;
  const { bot, refund } = await refundBot(
    "slash command",
    { run: () => "A".repeat(2001), onError },
    { onError },
    { onError },
  );

  expect(await refund()).toMatchObject(repliedPrivately("Something went wrong."));
  expect(bot.logged).toMatchObject([{ error: expect.any(RangeError) }]);
  expect(asked).toBe(0);
});

test("when Discord rejects the fallback too, both errors are logged", async () => {
  const { bot, refund } = await refundBot("slash command", { defer: true, run: fail });
  bot.failure.status = 400;
  await refund();

  expect(JSON.stringify(bot.calls)).not.toContain(outage.message);
  expect(bot.logged).toMatchObject([
    { error: outage },
    { error: { message: "Discord reply edit failed (400)" } },
  ]);
});

test("when saved data can't be loaded, only the app's onError runs", async () => {
  const state = createMemoryStore();
  const { get } = state;
  const unreachable = () => "unreachable";
  const refund = button({ id: "refund", run: () => "Refunded", onError: unreachable });
  const report = modal({
    id: "report",
    title: "Report",
    fields: {},
    run: () => "Sent",
    onError: unreachable,
  });
  const show = command({
    name: "show",
    description: "Show the refund button",
    run: async ({ make }) => ({ components: [row(await make(refund, { label: "Refund" }))] }),
  });
  const ask = command({ name: "ask", description: "Ask", run: ({ open }) => open(report) });
  const bot = httpDiscord({
    state,
    modules: [{ commands: [show, ask], components: [refund, report], onError: unreachable }],
    onError: ({ error, module }) => `${error.message} (${module})`,
  });
  const shown = await bot.command("show");
  const { custom_id } = shown.data.components[0].components[0];
  const opened = await bot.command("ask");

  state.get = fail;
  const answer = replied("Payments are down (undefined)");
  expect(await bot.click(custom_id)).toMatchObject(answer);
  expect(await bot.submit(opened.data.custom_id, {})).toMatchObject(answer);

  state.get = get;
  expect(await bot.click(custom_id)).toMatchObject(replied("Refunded"));
});

test("without a logger, an error is printed in full", async () => {
  const { refund } = await refundBot(
    "slash command",
    { run: fail },
    { name: "payments" },
    { logger: undefined },
  );
  const print = spyOn(console, "error").mockImplementation(() => {});

  try {
    await refund();
    expect(print.mock.calls).toEqual([
      ["[payments] interaction failed", { error: outage, handler: "refund", interactionId: "123" }],
    ]);
  } finally {
    print.mockRestore();
  }
});
