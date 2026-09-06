import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";

import {
  Events,
  type ButtonInteraction,
  type Client,
  type InteractionReplyOptions,
} from "discord.js";
import { z } from "zod";

import { button } from "../src/components.js";
import { Harmonia } from "../src/harmonia.js";
import type { Logger } from "../src/logger.js";
import { defineModule } from "../src/modules.js";
import type { StateStore } from "../src/store.js";

class RecordingStore implements StateStore {
  readonly values = new Map<string, string>();
  readonly lifetimes = new Map<string, number | null>();

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string, lifetimeMs: number | null): Promise<void> {
    this.values.set(key, value);
    this.lifetimes.set(key, lifetimeMs);
  }

  async delete(key: string): Promise<void> {
    this.values.delete(key);
  }

  async take(key: string): Promise<string | null> {
    const value = this.values.get(key) ?? null;
    this.values.delete(key);
    return value;
  }
}

interface InteractionFixture {
  interaction: ButtonInteraction;
  response: Promise<InteractionReplyOptions>;
}

interface ButtonInteractionFixtureData {
  id: string;
  customId: string;
  user: { id: string };
  deferred: boolean;
  readonly replied: boolean;
  isAutocomplete(): boolean;
  isChatInputCommand(): boolean;
  isUserContextMenuCommand(): boolean;
  isMessageContextMenuCommand(): boolean;
  isButton(): boolean;
  isMessageComponent(): boolean;
  isRepliable(): boolean;
  reply(data: InteractionReplyOptions): Promise<any>;
}

function clientFixture(): Client {
  const emitter = new EventEmitter();
  // SAFETY: routing tests use only Client's EventEmitter-compatible on/off/emit methods.
  return emitter as Client;
}

function interactionFixture(customId: string, userId: string): InteractionFixture {
  let resolveResponse: (response: InteractionReplyOptions) => void = () => undefined;
  const response = new Promise<InteractionReplyOptions>((resolve) => {
    resolveResponse = resolve;
  });
  let replied = false;
  const interaction: ButtonInteractionFixtureData = {
    id: crypto.randomUUID(),
    customId,
    user: { id: userId },
    deferred: false,
    get replied() {
      return replied;
    },
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => false,
    isButton: () => true,
    isMessageComponent: () => true,
    isRepliable: () => true,
    async reply(data: InteractionReplyOptions) {
      replied = true;
      resolveResponse(data);
    },
  };
  // SAFETY: component tests exercise only the ButtonInteraction members implemented above.
  return { interaction: interaction as ButtonInteraction, response };
}

const quietLogger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

describe("persisted components", () => {
  test("uses opaque tokens, enforces ownership, and atomically consumes once", async () => {
    const store = new RecordingStore();
    let runs = 0;
    const counter = button({
      id: "counter",
      state: z.object({ count: z.string().transform(Number) }),
      consume: "once",
      lifetime: "5m",
      run({ state }) {
        runs += 1;
        return `count:${state.count}`;
      },
    });
    const app = new Harmonia({
      state: store,
      logger: () => quietLogger,
      modules: [defineModule({ components: [counter] })],
    });
    const client = clientFixture();
    const detach = await app.attach(client);
    const component = await counter.make({
      label: "Count",
      state: { count: "3" },
      ownerId: "owner",
    });

    expect(component.custom_id).toMatch(/^h:[a-f0-9]{32}$/);
    expect(component.custom_id).not.toContain("counter");
    const key = `harmonia:component:${component.custom_id.slice(2)}`;
    expect(store.lifetimes.get(key)).toBe(300_000);
    expect(JSON.parse(store.values.get(key) ?? "null")).toEqual({
      definitionId: "counter",
      ownerId: "owner",
      shared: false,
      state: { count: "3" },
    });

    const stranger = interactionFixture(component.custom_id, "stranger");
    client.emit(Events.InteractionCreate, stranger.interaction);
    expect((await stranger.response).content).toBe("This interaction is no longer available.");
    expect(store.values.has(key)).toBeTrue();

    const first = interactionFixture(component.custom_id, "owner");
    const second = interactionFixture(component.custom_id, "owner");
    client.emit(Events.InteractionCreate, first.interaction);
    client.emit(Events.InteractionCreate, second.interaction);
    const contents = (await Promise.all([first.response, second.response])).map(
      ({ content }) => content,
    );

    expect(contents).toContain("count:3");
    expect(contents).toContain("This interaction is no longer available.");
    expect(runs).toBe(1);
    expect(store.values.has(key)).toBeFalse();
    await detach();
  });

  test("revalidates persisted schema input before invoking a handler", async () => {
    const store = new RecordingStore();
    let ran = false;
    const counter = button({
      id: "validated-counter",
      state: z.object({ count: z.string().transform(Number) }),
      run() {
        ran = true;
        return "unexpected";
      },
    });
    const app = new Harmonia({
      state: store,
      logger: () => quietLogger,
      modules: [
        defineModule({
          components: [counter],
          onError: () => "invalid persisted state",
        }),
      ],
    });
    const client = clientFixture();
    const detach = await app.attach(client);
    const component = await counter.make({ label: "Count", state: { count: "2" }, shared: true });
    const key = `harmonia:component:${component.custom_id.slice(2)}`;
    const persisted = JSON.parse(store.values.get(key) ?? "null");
    persisted.state = { count: 2 };
    store.values.set(key, JSON.stringify(persisted));

    const fixture = interactionFixture(component.custom_id, "anyone");
    client.emit(Events.InteractionCreate, fixture.interaction);

    expect((await fixture.response).content).toBe("invalid persisted state");
    expect(ran).toBeFalse();
    expect(store.values.has(key)).toBeFalse();
    await detach();
  });
});
