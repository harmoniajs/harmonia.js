import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";

import { Events, type Client } from "discord.js";

import { Harmonia } from "../src/harmonia.js";
import { defineModule } from "../src/modules.js";
import { createMemoryStore } from "../src/stores/memory.js";

function clientFixture(): Client {
  const emitter = new EventEmitter();
  // SAFETY: lifecycle tests use only Client's EventEmitter-compatible on/off methods.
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
});
