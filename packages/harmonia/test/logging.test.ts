import { afterEach, expect, mock, spyOn, test } from "bun:test";
import * as http from "../src/http.js";
import { command, guard, type LoggerFactory } from "../src/index.js";
import { gatewayDiscord, replied } from "./gateway-discord.js";
import { httpDiscord } from "./http-discord.js";

afterEach(() => mock.restore());

/** Creates a logger that keeps everything but `debug`. */
function recorder() {
  const lines: unknown[][] = [];
  const logger: LoggerFactory = (name) => {
    const write = (level: string) => (data: unknown, message?: string) =>
      void lines.push([level, name, message, data]);
    return { debug() {}, info: write("info"), warn: write("warn"), error: write("error") };
  };
  return { lines, logger };
}

const refund = { name: "refund", description: "Refund an order" };
const outage = new Error("Payments are down");

const steps = (about: object) => [
  ["info", "payments", "checking", about],
  ["warn", "payments", "slow", { seconds: 9, ...about }],
  ["error", "payments", "interaction failed", { error: outage, ...about }],
  ["info", "payments", "handler", about],
  ["info", "payments", "module", about],
  ["info", "payments", "app", about],
];

test("log says which module, handler and interaction it's from", async () => {
  const { lines, logger } = recorder();
  const bot = await gatewayDiscord({
    logger,
    modules: [
      {
        name: "payments",
        commands: [
          command({
            ...refund,
            guards: [
              guard(({ log, allow }) => {
                log.info("checking");
                return allow();
              }),
            ],
            run({ log }) {
              log.warn({ seconds: 9 }, "slow");
              throw outage;
            },
            onError: ({ log }) => log.info("handler"),
          }),
        ],
        onError: ({ log }) => log.info("module"),
      },
    ],
    onError: ({ log }) => log.info("app"),
  });

  await bot.command("refund");

  expect(lines).toEqual(steps({ handler: "refund", interactionId: expect.any(String) }));
});

test("over HTTP, log says which module, handler and interaction it's from", async () => {
  const { lines, logger } = recorder();
  const bot = httpDiscord({
    logger,
    modules: [
      {
        name: "payments",
        commands: [
          http.command({
            ...refund,
            guards: [
              ({ log }) => {
                log.info("checking");
                return http.allow();
              },
            ],
            run({ log }) {
              log.warn({ seconds: 9 }, "slow");
              throw outage;
            },
            onError: ({ log }) => log.info("handler"),
          }),
        ],
        onError: ({ log }) => log.info("module"),
      },
    ],
    onError: ({ log }) => log.info("app"),
  });

  await bot.command("refund");

  expect(lines).toEqual(steps({ handler: "refund", interactionId: "123" }));
});

test("log.error takes whatever was caught", async () => {
  const { lines, logger } = recorder();
  await gatewayDiscord({
    logger,
    modules: [
      {
        name: "payments",
        setup({ log }) {
          try {
            throw "offline";
          } catch (error) {
            log.error({ error, attempt: 1 }, "can't reach the bank");
          }
        },
      },
    ],
  });

  expect(lines).toEqual([
    [
      "error",
      "payments",
      "can't reach the bank",
      { error: new Error("offline", { cause: "offline" }), attempt: 1 },
    ],
  ]);
});

test("without a logger, everything but debug is printed", async () => {
  const print = (["debug", "info", "warn", "error"] as const).map((level) =>
    spyOn(console, level).mockImplementation(() => {}),
  );
  await gatewayDiscord({
    logger: undefined,
    modules: [
      {
        name: "payments",
        setup({ log }) {
          log.debug("connecting");
          log.info("connected");
          log.warn({ seconds: 9 });
          log.error({ error: outage }, "disconnected");
        },
      },
    ],
  });

  expect(print.map(({ mock }) => mock.calls)).toEqual([
    [],
    [["[payments] connected"]],
    [["[payments]", { seconds: 9 }]],
    [["[payments] disconnected", { error: outage }]],
  ]);
});

test("an error keeps its message, stack and cause as JSON", async () => {
  const { lines, logger } = recorder();
  const cause = new Error("offline", { cause: { bank: 1n } });
  const error = Object.assign(new Error("Payments are down", { cause }), { code: 503 });
  const run = () => {
    throw error;
  };
  const modules = [{ commands: [command({ ...refund, run })] }];
  const bot = await gatewayDiscord({ logger, modules });

  await bot.command("refund");

  const [, , , data] = lines[0]!;
  expect(data).toEqual({ error, handler: "refund", interactionId: expect.any(String) });
  expect(JSON.parse(JSON.stringify(data))).toEqual({
    error: {
      name: "Error",
      message: "Payments are down",
      stack: error.stack,
      code: 503,
      cause: { name: "Error", message: "offline", stack: cause.stack },
    },
    handler: "refund",
    interactionId: expect.any(String),
  });
});

test("a guard for the whole app can check which module it's in", async () => {
  const closed = guard(({ module, allow, deny }) =>
    module.name === "payments" ? deny("Closed today.") : allow(),
  );
  const ping = command({ name: "ping", description: "Ping", run: () => "Pong" });
  const bot = await gatewayDiscord({
    guards: [closed],
    modules: [
      { name: "payments", commands: [command({ ...refund, run: () => "Refunded" })] },
      { commands: [ping] },
    ],
  });

  expect(await bot.command("refund")).toMatchObject([replied("Closed today.")]);
  expect(await bot.command("ping")).toMatchObject([replied("Pong")]);
});

test("over HTTP, a guard for the whole app can check which module it's in", async () => {
  const run = () => "ok";
  const bot = httpDiscord({
    guards: [
      ({ module }) => (module?.name === "payments" ? http.deny("Closed today.") : http.allow()),
    ],
    commands: [http.command({ name: "ping", description: "Ping", run })],
    modules: [{ name: "payments", commands: [http.command({ ...refund, run })] }],
  });

  expect((await bot.command("refund")).data.content).toBe("Closed today.");
  expect((await bot.command("ping")).data.content).toBe("ok");
});
