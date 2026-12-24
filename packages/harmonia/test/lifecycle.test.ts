import { afterEach, describe, expect, jest, test } from "bun:test";
import { EventEmitter } from "node:events";

import { Events, type Client } from "discord.js";

import { command } from "../src/commands.js";
import { Harmonia } from "../src/harmonia.js";
import { command as httpCommand } from "../src/http.js";
import { defineModule } from "../src/modules.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { gatewayDiscord } from "./gateway-discord.js";
import { httpDiscord, signed } from "./http-discord.js";

afterEach(() => void jest.useRealTimers());

function clientFixture(): Client {
  const emitter = new EventEmitter();
  return emitter as Client;
}

describe("Harmonia lifecycle", () => {
  test("failed setup rolls back in reverse order and allows another attach", async () => {
    const events: string[] = [];
    let fail = true;
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: [
        defineModule({
          name: "first",
          setup() {
            events.push("setup:first");
            return () => {
              events.push("cleanup:first");
            };
          },
        }),
        defineModule({
          name: "second",
          setup() {
            events.push("setup:second");
            if (fail) throw new Error("setup failed");
            return () => {
              events.push("cleanup:second");
            };
          },
        }),
      ],
    });
    const client = clientFixture();

    await expect(app.attach(client)).rejects.toThrow("setup failed");
    expect(client.listenerCount(Events.InteractionCreate)).toBe(0);
    expect(events).toEqual(["setup:first", "setup:second", "cleanup:first"]);

    fail = false;
    const detach = await app.attach(client);
    expect(client.listenerCount(Events.InteractionCreate)).toBe(1);
    await detach();
    expect(events).toEqual([
      "setup:first",
      "setup:second",
      "cleanup:first",
      "setup:first",
      "setup:second",
      "cleanup:second",
      "cleanup:first",
    ]);
  });

  test("detach is async, reverse ordered, and idempotent", async () => {
    const events: string[] = [];
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: ["first", "second"].map((name) =>
        defineModule({
          name,
          setup() {
            events.push(`setup:${name}`);
            return async () => {
              await Promise.resolve();
              events.push(`cleanup:${name}`);
            };
          },
        }),
      ),
    });
    const client = clientFixture();
    const detach = await app.attach(client);

    await detach();
    await detach();

    expect(events).toEqual(["setup:first", "setup:second", "cleanup:second", "cleanup:first"]);
    expect(client.listenerCount(Events.InteractionCreate)).toBe(0);
  });

  test("detach lets running handlers finish before the modules clean up", async () => {
    const events: string[] = [];
    const saving = Promise.withResolvers<void>();
    const order = command({
      name: "order",
      description: "Place an order",
      async run() {
        await saving.promise;
        events.push("order saved");
        return "Ordered.";
      },
    });
    const bot = await gatewayDiscord({
      modules: [{ commands: [order], setup: () => () => void events.push("database closed") }],
    });
    await bot.command("order");
    const detaching = bot.detach();
    await bot.command("order");
    saving.resolve();
    await detaching;

    // The second one came too late.
    expect(events).toEqual(["order saved", "database closed"]);
    expect(bot.calls).toMatchObject([{ body: { data: { content: "Ordered." } } }]);
    expect(bot.warned).toEqual([]);
  });

  test("a command can detach the app", async () => {
    const events: string[] = [];
    const confirmed = Promise.withResolvers<void>();
    const shutdown = command({
      name: "shutdown",
      description: "Stop the bot",
      async run() {
        await confirmed.promise;
        await bot.detach();
        events.push("detached");
        return "Goodbye.";
      },
    });
    const bot = await gatewayDiscord({
      modules: [{ commands: [shutdown], setup: () => () => void events.push("cleaned up") }],
    });
    await bot.command("shutdown");
    jest.useFakeTimers();
    confirmed.resolve();
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(7999);
    expect(events).toEqual([]);
    jest.advanceTimersByTime(1);
    jest.useRealTimers();
    await Bun.sleep(0);
    expect(events).toEqual(["cleaned up", "detached"]);
    expect(bot.warned).toEqual([{ running: 1 }]);
  });

  test("detach waits over HTTP if the host doesn't", async () => {
    const saving = Promise.withResolvers<void>();
    let saved = false;
    const order = httpCommand({
      name: "order",
      description: "Place an order",
      defer: true,
      async run() {
        await saving.promise;
        saved = true;
        return "Ordered.";
      },
    });
    const { app, calls } = httpDiscord({ commands: [order] });
    const interaction = {
      id: "1",
      application_id: "456",
      token: "token",
      type: 2,
      user: { id: "2" },
      data: { type: 1, name: "order" },
    };
    const response = await app.fetch(await signed(JSON.stringify(interaction)));
    expect(await response.json()).toEqual({ type: 5, data: {} });

    const detaching = app.detach();
    await Bun.sleep(5);
    expect(saved).toBe(false);
    saving.resolve();
    await detaching;
    expect(calls).toMatchObject([{ method: "PATCH", body: { content: "Ordered." } }]);
  });
});
