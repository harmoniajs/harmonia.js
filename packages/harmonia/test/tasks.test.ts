import { afterEach, describe, expect, jest, test } from "bun:test";
import { EventEmitter } from "node:events";
import { Events, type Client } from "discord.js";
import { z } from "zod";
import { milliseconds, type Duration } from "../src/duration.js";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { TaskConfig, TaskOptions } from "../src/index.js";
import type { AtomicStateStore, StateStore } from "../src/store.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot } from "../src/testing.js";
import { errorLog } from "./error-log.js";
import { httpDiscord } from "./http-discord.js";

const noon = new Date("2026-01-01T12:00:00Z");
const state = z.object({ text: z.string() });
type Reminder = TaskOptions<typeof state>;

/** Starts a clock that only moves with `later()`. */
function stopClock() {
  jest.useFakeTimers();
  jest.setSystemTime(noon);
}

/** Moves the clock a minute at a time, and lets what was waiting for it finish. */
async function later(time: Duration) {
  for (let left = milliseconds(time); left > 0; left -= 60_000) {
    jest.advanceTimersByTime(Math.min(left, 60_000));
    await settled();
  }
}

async function settled() {
  for (let turn = 0; turn < 10; turn++) await new Promise(setImmediate);
}

afterEach(() => void jest.useRealTimers());

/** Lets a test cut a bot off from its store, as if its process crashed. */
function freezable(store: AtomicStateStore) {
  let online = Promise.resolve();
  const state = { ...store };
  for (const method of ["get", "set", "take", "compareAndSet"] as const) {
    const call: (...args: any[]) => Promise<any> = store[method];
    state[method] = async (...args: any[]) => {
      await online;
      return call(...args);
    };
  }
  /** Returns a function that undoes it. */
  function freeze() {
    const { promise, resolve } = Promise.withResolvers<void>();
    online = promise;
    return resolve;
  }
  return { state, freeze };
}

interface Actions {
  schedule(options: Reminder): Promise<string>;
  cancel(id: string): Promise<boolean>;
}

/** A bot with one task and a `/do` command. They're written differently, but do the same. */
const runtimes = [
  {
    runtime: "Gateway",
    createBot(
      run: TaskConfig<typeof state>["run"],
      act: (actions: Actions) => Promise<string>,
      retry?: readonly Duration[],
    ) {
      const { logged, logger } = errorLog();
      const remind = gateway.task({ id: "remind", state, retry, run });
      const perform = gateway.command({
        name: "do",
        description: "Do something",
        run: () => act(remind),
      });
      const bot = testBot({ modules: [{ commands: [perform], tasks: [remind] }], logger });
      return { bot, logged };
    },
  },
  {
    runtime: "HTTP",
    createBot(
      run: (context: { state: { text: string } }) => void | Promise<unknown>,
      act: (actions: Actions) => Promise<string>,
      retry?: readonly Duration[],
    ) {
      const { logged, logger } = errorLog();
      const remind = http.task({ id: "remind", state, retry, run });
      const perform = http.command({
        name: "do",
        description: "Do something",
        run: ({ schedule, cancel }) =>
          act({ schedule: (options) => schedule(remind, options), cancel }),
      });
      const bot = httpBot({ modules: [{ commands: [perform], tasks: [remind] }], logger });
      return { bot, logged };
    },
  },
];

describe.each(runtimes)("over $runtime", ({ createBot }) => {
  test("runs a task with the state that it was scheduled with", async () => {
    const reminders: string[] = [];
    let text = "Stretch!";
    const { bot } = createBot(
      ({ state }) => void reminders.push(state.text),
      async ({ schedule }) => {
        await schedule({ in: "2h", state: { text } });
        return "I'll remind you.";
      },
    );
    expect((await bot.command("do")).content).toBe("I'll remind you.");
    text = "Drink water!";
    await bot.command("do");
    expect(reminders).toEqual([]);

    await bot.runTasks();
    expect(reminders).toEqual(["Stretch!", "Drink water!"]);
    await bot.runTasks();
    expect(reminders).toHaveLength(2);
  });

  test("cancels a task once", async () => {
    let runs = 0;
    let id = "";
    const { bot } = createBot(
      () => void runs++,
      async ({ schedule, cancel }) => {
        if (id) return String(await cancel(id));
        return (id = await schedule({ in: "2h", state: { text: "" } }));
      },
    );
    await bot.command("do");
    expect((await bot.command("do")).content).toBe("true");
    expect((await bot.command("do")).content).toBe("false");
    await bot.runTasks();
    expect(runs).toBe(0);
  });

  test("logs a task that fails, and doesn't run it again", async () => {
    let id = "";
    const { bot, logged } = createBot(
      async () => {
        throw new Error("Their DMs are closed");
      },
      async ({ schedule }) => (id = await schedule({ in: "2h", state: { text: "" } })),
    );
    await bot.command("do");
    await bot.runTasks();
    await bot.runTasks();
    expect(logged).toEqual([
      { error: new Error("Their DMs are closed"), handler: "remind", taskId: id },
    ]);
  });

  test("tries again as often as `retry` says", async () => {
    let id = "";
    let runs = 0;
    const { bot, logged } = createBot(
      async () => {
        runs++;
        throw new Error("Discord is down");
      },
      async ({ schedule }) => (id = await schedule({ in: "2h", state: { text: "" } })),
      ["10s", "1m"],
    );
    await bot.command("do");
    for (let turn = 0; turn < 5; turn++) await bot.runTasks();
    expect(runs).toBe(3);
    expect(logged.map(({ taskId }) => taskId)).toEqual([id, id, id]);
  });

  test("stops trying again once it works or is cancelled", async () => {
    let id = "";
    const runs: string[] = [];
    const { bot } = createBot(
      async ({ state: { text } }) => {
        runs.push(text);
        if (text === "cancelled" || runs.length === 1) throw new Error("Discord is down");
      },
      async ({ schedule, cancel }) => {
        if (id) return String(await cancel(id));
        await schedule({ in: "1h", state: { text: "works" } });
        return (id = await schedule({ in: "2h", state: { text: "cancelled" } }));
      },
      ["10s", "10s", "10s"],
    );
    await bot.command("do");
    await bot.runTasks();
    expect((await bot.command("do")).content).toBe("true");
    for (let turn = 0; turn < 3; turn++) await bot.runTasks();
    expect(runs).toEqual(["works", "cancelled", "works"]);
  });

  test("can't cancel a task that's running, but it doesn't try again", async () => {
    let id = "";
    let runs = 0;
    const { promise: working, reject: fail } = Promise.withResolvers<void>();
    const { bot } = createBot(
      () => {
        runs++;
        return working;
      },
      async ({ schedule, cancel }) => {
        if (id) return String(await cancel(id));
        return (id = await schedule({ in: "2h", state: { text: "" } }));
      },
      ["10s"],
    );
    await bot.command("do");
    const running = bot.runTasks();
    await settled();
    expect((await bot.command("do")).content).toBe("false");
    fail(new Error("Discord is down"));
    await running;
    await bot.runTasks();
    expect(runs).toBe(1);
  });

  test("doesn't save a task that couldn't run", async () => {
    let options: any;
    let runs = 0;
    const { bot, logged } = createBot(
      () => void runs++,
      ({ schedule }) => schedule(options),
    );
    for (options of [
      { in: "2h" },
      { in: "2h", state: { text: 1 } },
      { in: "soon", state: { text: "" } },
      { at: new Date("soon"), state: { text: "" } },
    ])
      await bot.command("do");
    expect(logged.map(({ error }) => error.message)).toEqual([
      "Task remind is missing state",
      expect.stringContaining("text: "),
      'Expected positive milliseconds or text such as "10m", not soon',
      "`at` isn't a valid date",
    ]);
    await bot.runTasks();
    expect(runs).toBe(0);
  });

  test("a task can schedule another one", async () => {
    const reminders: string[] = [];
    let again: Actions["schedule"];
    const { bot } = createBot(
      async ({ state: { text } }) => {
        reminders.push(text);
        await again({ in: "1d", state: { text: `${text} again` } });
      },
      ({ schedule }) => (again = schedule)({ in: "1d", state: { text: "Stretch" } }),
    );
    await bot.command("do");
    await bot.runTasks();
    await bot.runTasks();
    expect(reminders).toEqual(["Stretch", "Stretch again"]);
  });
});

/** A Discord.js client, as far as tasks need one. */
function createClient(application: string, ready = true) {
  const client = { application: { id: application }, isReady: () => ready };
  return Object.assign(new EventEmitter(), client) as unknown as Client;
}

/** A bot that remembers its reminders. Bots with the same `store` can be from the same process. */
async function reminderBot(
  store: StateStore,
  { application = "1", schema = state, tasks = true, client = createClient(application) } = {},
) {
  const reminders: string[] = [];
  const { logged, logger } = errorLog();
  const remind = gateway.task({
    id: "remind",
    state: schema,
    run: ({ state }) => void reminders.push(state.text),
  });
  const modules = [{ tasks: tasks ? [remind] : [gateway.task({ id: "other", run() {} })] }];
  const detach = await new gateway.Harmonia({ modules, state: store, logger }).attach(client);
  await settled();
  return { remind, reminders, logged, detach };
}

describe("on Discord.js", () => {
  test("runs tasks on time", async () => {
    stopClock();
    const { remind, reminders } = await reminderBot(createMemoryStore());
    await remind.schedule({ in: "2h", state: { text: "in 2 hours" } });
    await remind.schedule({ in: "5s", state: { text: "in 5 seconds" } });
    await remind.schedule({ at: new Date("2026-01-01T12:30:00Z"), state: { text: "at 12:30" } });
    await remind.schedule({ at: new Date("2025-01-01T00:00:00Z"), state: { text: "last year" } });
    await later("1s");
    expect(reminders).toEqual(["last year"]);
    await later("4s");
    expect(reminders).toEqual(["last year", "in 5 seconds"]);
    await later("29m");
    expect(reminders).toHaveLength(2);
    await later("1m");
    expect(reminders).toHaveLength(3);
    await later("89m");
    expect(reminders).toEqual(["last year", "in 5 seconds", "at 12:30"]);
    await later("1m");
    expect(reminders.at(-1)).toBe("in 2 hours");
  });

  test("waits longer than a timer can", async () => {
    const { remind, reminders, detach } = await reminderBot(createMemoryStore());
    await remind.schedule({ in: "60d", state: { text: "too early" } });
    await Bun.sleep(5);
    expect(reminders).toEqual([]);
    await detach();
  });

  test("runs what it missed while it was off", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = await reminderBot(store);
    await before.remind.schedule({ in: "1h", state: { text: "missed" } });
    await before.remind.schedule({ in: "3h", state: { text: "on time" } });
    await before.detach();
    await later("2h");
    expect(before.reminders).toEqual([]);

    const after = await reminderBot(store);
    await later("1s");
    expect(after.reminders).toEqual(["missed"]);
    await later("1h");
    expect(after.reminders).toEqual(["missed", "on time"]);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test("forgets a task that's cancelled", async () => {
    stopClock();
    const store = createMemoryStore();
    const { remind, reminders } = await reminderBot(store);
    const id = await remind.schedule({ in: "1m", state: { text: "Stretch!" } });
    expect(await remind.cancel(id)).toBe(true);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
    await later("5m");
    expect(reminders).toEqual([]);
  });

  test("runs a task once if several processes share a store", async () => {
    stopClock();
    const store = createMemoryStore();
    const other = await reminderBot(store, { application: "2" });
    const bots = [await reminderBot(store), await reminderBot(store)] as const;
    await bots[0].remind.schedule({ in: "10m", state: { text: "once" } });
    await bots[0].remind.schedule({ in: "20m", state: { text: "after one stops" } });
    await later("10m");
    expect(bots.flatMap(({ reminders }) => reminders)).toEqual(["once"]);

    await bots[0].detach();
    await later("10m");
    expect(bots[1].reminders).toContain("after one stops");
    expect(other.reminders).toEqual([]);
    expect(bots.flatMap(({ logged }) => logged)).toEqual([]);
  });

  test("keeps every task when several are scheduled at once", async () => {
    stopClock();
    const store = createMemoryStore();
    const bots = [await reminderBot(store), await reminderBot(store)];
    const numbers = Array.from({ length: 50 }, (_, index) => String(index));
    await Promise.all(
      numbers.map((text, index) => bots[index % 2]!.remind.schedule({ in: "1h", state: { text } })),
    );
    await later("1h");
    const reminders = bots.flatMap((bot) => bot.reminders);
    expect(reminders.sort((a, b) => Number(a) - Number(b))).toEqual(numbers);
  });

  test("keeps a task that doesn't fit the code anymore", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = await reminderBot(store);
    const taskId = await before.remind.schedule({ in: "1m", state: { text: "Stretch!" } });
    await before.detach();

    const missing = await reminderBot(store, { tasks: false });
    await later("5m");
    expect(missing.logged).toEqual([
      {
        error: new Error("Register remind in `tasks` to run it"),
        handler: "remind",
        taskId,
      },
    ]);
    await missing.detach();

    const schema = state.extend({ at: z.string() });
    const changed = await reminderBot(store, { schema });
    await later("1h");
    expect(changed.logged).toHaveLength(1);
    await changed.detach();

    const undone = await reminderBot(store);
    await later("1h");
    expect(undone.reminders).toEqual(["Stretch!"]);
  });

  /** A bot with a task that always fails, and writes down when. */
  async function flakyBot(store: StateStore, tries: string[]) {
    const flaky = gateway.task({
      id: "flaky",
      retry: ["10s", "10m"],
      async run() {
        tries.push(new Date().toISOString().slice(11, 19));
        throw new Error("Discord is down");
      },
    });
    const { logger } = errorLog();
    const app = new gateway.Harmonia({ modules: [{ tasks: [flaky] }], state: store, logger });
    const detach = await app.attach(createClient("1"));
    await settled();
    return { flaky, detach };
  }

  test("waits before each new try, also after a restart", async () => {
    stopClock();
    const store = createMemoryStore();
    const tries: string[] = [];
    const before = await flakyBot(store, tries);
    await before.flaky.schedule({ in: "5m" });
    await later("5m");
    await later("10s");
    expect(tries).toEqual(["12:05:00", "12:05:10"]);
    await before.detach();

    await flakyBot(store, tries);
    await later("1h");
    expect(tries).toEqual(["12:05:00", "12:05:10", "12:15:10"]);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test.each([
    ["reading the task", "harmonia:task:", ["get"]],
    ["claiming the task", "harmonia:task:", ["compareAndSet", "take"]],
    ["changing the list", "harmonia:tasks:", ["compareAndSet"]],
  ] as const)("a process that's slow at %s leaves a retry alone", async (_, prefix, methods) => {
    stopClock();
    const store = createMemoryStore();
    const { promise: continues, resolve } = Promise.withResolvers<void>();
    const slow = { ...store };
    for (const method of methods) {
      const call: (...args: any[]) => Promise<any> = store[method];
      slow[method] = async (...args: any[]) => {
        if (args[0].startsWith(prefix)) await continues;
        return call(...args);
      };
    }
    const tries: string[] = [];
    const { flaky } = await flakyBot(store, tries);
    await flakyBot(slow, tries);
    const id = await flaky.schedule({ in: "5m" });
    await later("5m");
    resolve();
    await settled();
    expect(tries).toEqual(["12:05:00"]);
    const waiting = JSON.parse((await store.get("harmonia:tasks:1")) ?? "{}");
    expect(waiting).toEqual({ [id]: Date.parse("2026-01-01T12:05:10Z") });

    await later("10s");
    expect(tries).toEqual(["12:05:00", "12:05:10"]);
  });

  /** A bot with a task that runs until its `work` ends. */
  async function workingBot(store: AtomicStateStore, retry?: readonly Duration[]) {
    const tries: { at: string; work: PromiseWithResolvers<void> }[] = [];
    const { state, freeze } = freezable(store);
    const save = gateway.task({
      id: "save",
      retry,
      run() {
        const work = Promise.withResolvers<void>();
        tries.push({ at: new Date().toISOString().slice(11, 19), work });
        return work.promise;
      },
    });
    const { warned, logger } = errorLog();
    const modules = [{ tasks: [save] }];
    await new gateway.Harmonia({ modules, state, logger }).attach(createClient("1"));
    await settled();
    // Starts what it missed.
    jest.advanceTimersByTime(0);
    await settled();
    return { save, tries, warned, freeze };
  }

  test("a crash counts as a failed try", async () => {
    stopClock();
    const store = createMemoryStore();
    const bots: Awaited<ReturnType<typeof workingBot>>[] = [];
    async function start() {
      const bot = await workingBot(store, ["10s", "5m"]);
      bots.push(bot);
      return bot;
    }
    const { save, freeze } = await start();
    const taskId = await save.schedule({ in: "1m" });
    await later("1m");
    freeze();

    const second = await start();
    await later("10m");
    second.freeze();
    const third = await start();
    await later("10m");
    third.freeze();
    const fourth = await start();
    await later("1h");
    expect(bots.map(({ tries }) => tries.map(({ at }) => at))).toEqual([
      ["12:01:00"],
      // It takes a minute without a sign of life.
      ["12:02:00"],
      ["12:16:00"],
      [],
    ]);
    expect(second.warned).toEqual([{ handler: "save", taskId }]);
    expect(fourth.warned).toEqual([]);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test("tries again as usual after a crash", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = await workingBot(store, ["10s", "5m"]);
    const id = await before.save.schedule({ in: "1m" });
    await later("1m");
    before.freeze();
    const { save, tries, warned } = await workingBot(store, ["10s", "5m"]);
    await later("1m");
    tries[0]!.work.reject(new Error("Discord is down"));
    await settled();
    await later("5m");
    expect(tries.map(({ at }) => at)).toEqual(["12:02:00", "12:07:00"]);
    expect(warned).toHaveLength(1);
    tries[1]!.work.resolve();
    await settled();
    expect(await save.cancel(id)).toBe(false);
  });

  test("a task without `retry` never runs twice", async () => {
    stopClock();
    const store = createMemoryStore();
    const { save, tries, freeze } = await workingBot(store);
    await save.schedule({ in: "1m" });
    await later("1m");
    expect(tries).toHaveLength(1);
    freeze();
    const after = await workingBot(store);
    await later("1h");
    expect(after.tries).toEqual([]);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test("a task can take long if several processes share a store", async () => {
    stopClock();
    const store = createMemoryStore();
    let renewals = 0;
    const flaky: AtomicStateStore = {
      ...store,
      async compareAndSet(key, ...args) {
        if (key.startsWith("harmonia:task:") && ++renewals === 5) throw new Error("No connection");
        return store.compareAndSet(key, ...args);
      },
    };
    const bots = [await workingBot(flaky, ["10s"]), await workingBot(flaky, ["10s"])];
    const id = await bots[0]!.save.schedule({ in: "1m" });
    await later("1h");
    expect(renewals).toBeGreaterThan(5);
    const tries = bots.flatMap((bot) => bot.tries);
    expect(tries).toHaveLength(1);
    tries[0]!.work.resolve();
    await settled();
    expect(await store.get(`harmonia:task:${id}`)).toBeNull();
    await later("5m");
    expect(bots.flatMap((bot) => bot.tries)).toHaveLength(1);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test("a process that was frozen leaves the new try alone", async () => {
    stopClock();
    const store = createMemoryStore();
    const frozen = await workingBot(store, ["10s", "10s"]);
    const other = await workingBot(store, ["10s", "10s"]);
    await frozen.save.schedule({ in: "2m" });
    await later("2m");
    expect([frozen, other].map(({ tries }) => tries.length)).toEqual([1, 0]);
    const thaw = frozen.freeze();
    await later("1m");
    expect(other.tries).toHaveLength(1);

    thaw();
    frozen.tries[0]!.work.reject(new Error("Discord is down"));
    await later("1m");
    other.tries[0]!.work.resolve();
    await later("1h");
    expect([frozen, other].map(({ tries }) => tries.length)).toEqual([1, 1]);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
  });

  test("gives up a task that doesn't fit after a week", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = await reminderBot(store);
    await before.remind.schedule({ in: "1m", state: { text: "Stretch!" } });
    await before.detach();
    jest.setSystemTime(new Date("2026-01-09T12:00:00Z"));
    const missing = await reminderBot(store, { tasks: false });
    await later("1s");
    expect(missing.logged).toHaveLength(1);
    expect(await store.get("harmonia:tasks:1")).toBeNull();
    const undone = await reminderBot(store);
    await later("1h");
    expect(undone.reminders).toEqual([]);
  });

  test("tries again when the store was down", async () => {
    stopClock();
    const memory = createMemoryStore();
    let down = false;
    const { remind, reminders, logged } = await reminderBot({
      ...memory,
      async get(key) {
        if (down) throw new Error("No connection");
        return memory.get(key);
      },
    });
    await remind.schedule({ in: "1m", state: { text: "late" } });
    down = true;
    await later("5m");
    expect(reminders).toEqual([]);
    expect(logged[0]).toEqual({ error: new Error("No connection") });
    down = false;
    await later("2m");
    expect(reminders).toEqual(["late"]);
  });

  test("a shutdown waits for a running task, and keeps what it schedules", async () => {
    stopClock();
    const store = createMemoryStore();
    const saving = Promise.withResolvers<void>();
    const events: string[] = [];
    const save = gateway.task({
      id: "save",
      async run() {
        await saving.promise;
        await save.schedule({ in: "1m" });
        events.push("saved");
      },
    });
    const modules = [{ tasks: [save], setup: () => () => void events.push("cleaned up") }];
    const app = new gateway.Harmonia({ modules, state: store });
    const detach = await app.attach(createClient("1"));
    await save.schedule({ in: "1s" });
    await later("1s");
    const detaching = detach();
    await settled();
    expect(events).toEqual([]);
    saving.resolve();
    await detaching;
    expect(events).toEqual(["saved", "cleaned up"]);

    await later("5m");
    expect(events).toHaveLength(2);
    await app.attach(createClient("1"));
    await settled();
    await later("1s");
    expect(events).toEqual(["saved", "cleaned up", "saved"]);
  });

  test("starts when the client is ready", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = await reminderBot(store);
    await before.remind.schedule({ in: "1m", state: { text: "Stretch!" } });
    await before.detach();

    const client = createClient("1", false);
    const { remind, reminders, detach } = await reminderBot(store, { client });
    await later("5m");
    expect(reminders).toEqual([]);
    await expect(remind.schedule({ in: "1m", state: { text: "" } })).rejects.toThrow("Log in");
    client.emit(Events.ClientReady, client as Client<true>);
    await settled();
    await later("1s");
    expect(reminders).toEqual(["Stretch!"]);

    await detach();

    const never = createClient("1", false);
    const stopped = await reminderBot(store, { client: never });
    await stopped.detach();
    expect(never.listenerCount(Events.ClientReady)).toBe(0);
  });

  test("explains what's wrong with the setup", async () => {
    const remind = gateway.task({ id: "remind", run() {} });
    await expect(remind.schedule({ in: "1m" })).rejects.toThrow(
      "Register remind in a module's `tasks` before using it",
    );
    const create = (tasks: gateway.AnyTaskDefinition[], state: StateStore = createMemoryStore()) =>
      new gateway.Harmonia({ modules: [{ tasks }], state });
    expect(() => create([remind, remind])).toThrow("Duplicate task: remind");
    const { compareAndSet: _, ...store } = createMemoryStore();
    expect(() => create([remind], store)).toThrow("Tasks need a store with `compareAndSet()`");
    create([remind]);
    expect(() => create([remind])).toThrow("already bound to another Harmonia instance");
  });
});

describe("on a host that forgets everything after a request", () => {
  /** A bot that remembers its reminders, and what it has to be woken up for. */
  function reminderBot(config: Partial<http.HttpConfig> = {}) {
    const reminders: object[] = [];
    const scheduled: { id: string; deadline: number }[] = [];
    const remind = http.task({
      id: "remind",
      state,
      run: ({ env, state }) => void reminders.push({ env, ...state }),
    });
    const command = http.command({
      name: "remind",
      description: "Get a reminder",
      run: ({ schedule }) => schedule(remind, { in: "2h", state: { text: "Stretch!" } }),
    });
    const bot = httpDiscord({
      modules: [{ commands: [command], tasks: [remind] }],
      state: createMemoryStore(),
      schedule: (id, deadline) => void scheduled.push({ id, deadline }),
      ...config,
    });
    return { bot, remind, reminders, scheduled };
  }

  test("runs a task when `schedule` calls back", async () => {
    stopClock();
    const { bot, reminders, scheduled } = reminderBot();
    await bot.command("remind");
    const [{ id, deadline } = { id: "", deadline: 0 }] = scheduled;
    expect(new Date(deadline)).toEqual(new Date("2026-01-01T14:00:00Z"));
    const env = { key: "secret" } as http.HttpEnv;
    await Promise.all([bot.app.wake(env, id), bot.app.wake(env, id)]);
    expect(reminders).toEqual([{ env, text: "Stretch!" }]);
  });

  test("asks for another call if the task doesn't fit the code anymore", async () => {
    stopClock();
    const store = createMemoryStore();
    const before = reminderBot({ state: store });
    await before.bot.command("remind");
    const { id } = before.scheduled[0]!;
    await later("2h");

    const missing = reminderBot({ state: store, modules: [] });
    await missing.bot.app.wake({} as http.HttpEnv, id);
    expect(missing.bot.logged[0]?.error.message).toBe("Register remind in `tasks` to run it");
    expect(missing.scheduled).toEqual([{ id, deadline: Date.parse("2026-01-01T15:00:00Z") }]);

    const undone = reminderBot({ state: store });
    await undone.bot.app.wake({} as http.HttpEnv, id);
    expect(undone.reminders).toMatchObject([{ text: "Stretch!" }]);
    expect(undone.scheduled).toEqual([]);
  });

  test("a crash counts as a failed try", async () => {
    stopClock();
    const store = createMemoryStore();
    const env = {} as http.HttpEnv;
    let tries = 0;
    const scheduled: { id: string; deadline: number }[] = [];
    function savingBot(state: StateStore) {
      const save = http.task({
        id: "save",
        retry: ["10s"],
        run: () => (++tries === 1 ? new Promise(() => {}) : undefined),
      });
      const command = http.command({
        name: "save",
        description: "Save later",
        run: ({ schedule }) => schedule(save, { in: "1h" }),
      });
      const schedule = (id: string, deadline: number) => void scheduled.push({ id, deadline });
      return httpDiscord({ commands: [command], tasks: [save], state, schedule });
    }
    const { state, freeze } = freezable(store);
    const before = savingBot(state);
    await before.command("save");
    const { id } = scheduled.pop()!;
    void before.app.wake(env, id);
    await settled();
    freeze();

    // Durable Objects call an alarm again if it was interrupted.
    const { app, warned } = savingBot(store);
    await app.wake(env, id);
    expect(tries).toBe(1);
    expect(scheduled).toEqual([{ id, deadline: Date.parse("2026-01-01T12:01:00Z") }]);
    await later("1m");
    await app.wake(env, id);
    expect(tries).toBe(2);
    expect(warned).toEqual([{ handler: "save", taskId: id.replace("harmonia:task:", "") }]);
    expect(await store.get(id)).toBeNull();
    expect(scheduled).toHaveLength(1);
  });

  test("a resident handler runs tasks by itself", async () => {
    stopClock();
    const config = { state: createMemoryStore(), schedule: undefined, resident: true };
    const before = reminderBot(config);
    await before.bot.command("remind", before.bot.app);
    expect(before.bot.logged[0]?.error.message).toContain("Call `attach()`");
    await before.bot.app.attach();
    await before.bot.command("remind", before.bot.app);
    await before.bot.app.detach();
    await later("3h");
    expect(before.reminders).toEqual([]);

    const after = reminderBot(config);
    await after.bot.app.attach();
    await after.bot.command("remind", after.bot.app);
    await later("1s");
    expect(after.reminders).toEqual([{ env: {}, text: "Stretch!" }]);
    await later("2h");
    expect(after.reminders).toHaveLength(2);
    await after.bot.app.detach();
  });

  test("explains what's wrong with the setup", async () => {
    const { bot, remind } = reminderBot({ schedule: undefined });
    await bot.command("remind");
    expect(bot.logged[0]?.error.message).toBe(
      "Set `schedule` or `resident` in createHandler to use tasks",
    );

    const command = http.command({
      name: "remind",
      description: "Get a reminder",
      run: ({ schedule }) => schedule(remind, { in: "2h", state: { text: "" } }),
    });
    const other = httpDiscord({ commands: [command] });
    await other.command("remind");
    expect(other.logged[0]?.error.message).toBe("Register remind in `tasks` before using it");

    const { compareAndSet: _, ...store } = createMemoryStore();
    const basic = reminderBot({ state: store });
    await basic.bot.command("remind");
    expect(basic.bot.logged[0]?.error.message).toBe("Tasks need a store with `compareAndSet()`");
    expect(basic.scheduled).toEqual([]);

    expect(() => httpDiscord({ tasks: [remind] })).toThrow("Set `state` in createHandler");
    const twice = { tasks: [remind, remind], state: createMemoryStore() };
    expect(() => httpDiscord(twice)).toThrow("Duplicate task: remind");
  });
});
