import { describe, expect, test } from "bun:test";
import type { StringSelectMenuInteraction, InteractionReplyOptions } from "discord.js";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { render, view, ViewManager, type ViewTransport } from "../src/index.js";
import {
  background,
  counter,
  formatting,
  invalidLayout,
  media,
  selects,
  slowCounter,
  expiring,
  oversized,
  staticCleanup,
  finishable,
} from "./fixtures.js";

function transport() {
  const sent: InteractionReplyOptions[] = [];
  let fail = false;
  const io: ViewTransport = {
    async send(payload) {
      sent.push(payload);
      return { channelId: "channel", messageId: "message" };
    },
    async edit(_target, payload) {
      if (fail) throw new Error("Discord unavailable");
      sent.push(payload);
    },
  };
  return {
    io,
    sent,
    fail(value: boolean) {
      fail = value;
    },
  };
}

function actionId(payload: InteractionReplyOptions, action: string): string {
  const match = JSON.stringify(payload).match(new RegExp(`hv:[a-f0-9]{32}:\\d+:${action}`));
  if (!match) throw new Error(`Missing action ${action}`);
  return match[0];
}

function interaction(customId: string, user = "owner", componentType = 2, values: string[] = []) {
  const replies: unknown[] = [];
  const fixture = {
    customId,
    user: { id: user },
    message: { id: "message" },
    channelId: "channel",
    componentType,
    values,
    replied: false,
    deferred: false,
    isMessageComponent: () => true,
    isButton: () => componentType === 2,
    isAnySelectMenu: () => componentType !== 2,
    async deferUpdate(): Promise<any> {
      fixture.deferred = true;
    },
    async reply(value: InteractionReplyOptions): Promise<any> {
      replies.push(value);
      fixture.replied = true;
    },
    async followUp(value: InteractionReplyOptions): Promise<any> {
      replies.push(value);
    },
  };
  // SAFETY: this fixture implements every interaction member used by ViewManager dispatch.
  return { interaction: fixture as StringSelectMenuInteraction, fixture, replies };
}

describe("Solid renderer", () => {
  test("disposes one-shot roots and identifies invalid nesting", () => {
    let cleaned = false;
    render(() =>
      staticCleanup(() => {
        cleaned = true;
      }),
    );
    expect(cleaned).toBe(true);
    expect(() => render(invalidLayout)).toThrow("root > Message > Text > Row");
    expect(JSON.stringify(render(media))).toContain('"file":{"url":"attachment://report.txt"}');
  });
  test("compiles real JSX and mixes formatting helpers with raw Markdown", () => {
    const json = JSON.stringify(render(formatting));
    expect(json).toContain("## Counter\\n**Value:** 2 **raw**");
    expect(json).toContain("``a`b``");
    expect(json).toContain("1. One\\n2. Two");
    expect(json).toContain("https://example.com/a%28b%29");
    expect(json).toContain("<t:0:R>");
  });

  test("serializes actions, preserves Solid memos, rejects stale and unauthorized clicks", async () => {
    const store = createMemoryStore();
    const output = transport();
    const errors: unknown[] = [];
    const views = new ViewManager({
      state: store,
      edit: output.io.edit,
      onError: (error) => errors.push(error),
    });
    const handle = await views.mount(counter(), {
      state: { count: 0, visible: true },
      ownerId: "owner",
      transport: output.io,
    });
    const id = actionId(output.sent[0]!, "increment");
    const wrong = interaction(id, "stranger");
    await views.dispatch(wrong.interaction);
    expect(JSON.stringify(wrong.replies)).toContain("belongs to someone else");
    const first = interaction(id);
    const second = interaction(id);
    await Promise.all([views.dispatch(first.interaction), views.dispatch(second.interaction)]);
    expect(first.fixture.deferred).toBe(true);
    expect(handle.state.count).toBe(1);
    expect(JSON.stringify(output.sent.at(-1))).toContain("**Counter:** 1 / 2");
    expect(JSON.stringify(second.replies)).toContain("no longer available");
    await handle.setState((set) => set("count", 4));
    expect(handle.state.count).toBe(4);
    const invalid = interaction(actionId(output.sent.at(-1)!, "invalid"));
    await views.dispatch(invalid.interaction);
    expect(handle.state.count).toBe(4);
    expect(errors).toHaveLength(1);
    await views.dispatch(interaction(actionId(output.sent.at(-1)!, "hide")).interaction);
    expect(handle.state.visible).toBe(false);
    expect(JSON.stringify(output.sent.at(-1))).not.toContain("custom_id");
    await handle.setState({ visible: true });
    expect(actionId(output.sent.at(-1)!, "increment")).toContain("increment");
    await handle.dispose();
  });

  test("rehydrates durable state and callbacks into a new Solid root", async () => {
    const store = createMemoryStore();
    const output = transport();
    let cleaned = 0;
    const first = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await first.mount(
      counter(() => cleaned++),
      { state: { count: 2, visible: true }, ownerId: "owner", durable: true, transport: output.io },
    );
    await handle.setState((set) => set("count", 7));
    const id = actionId(output.sent.at(-1)!, "increment");
    await first.detach();
    expect(cleaned).toBe(1);
    const second = new ViewManager({ state: store, edit: output.io.edit });
    const restored = await second.restore(handle.id, counter());
    expect(restored?.state.count).toBe(7);
    await second.dispatch(interaction(id).interaction);
    expect(restored?.state.count).toBe(8);
    await restored?.dispose();
    expect(await store.get(`harmonia:view:${handle.id}`)).toBeNull();
  });

  test("batches external Solid updates and cleans up after a failed final edit", async () => {
    const output = transport();
    const store = createMemoryStore();
    let update = (_value: number[]) => {};
    let cleaned = 0;
    const views = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await views.mount(
      background(
        (write) => {
          update = write;
        },
        () => cleaned++,
      ),
      { state: { title: "Progress" }, shared: true, transport: output.io },
    );
    update([3, 4, 5]);
    await handle.flush();
    expect(JSON.stringify(output.sent.at(-1))).toContain('"content":"5"');
    output.fail(true);
    await expect(handle.end(formatting)).rejects.toThrow("Discord unavailable");
    expect(cleaned).toBe(1);
    expect(await store.get(`harmonia:view:${handle.id}`)).toBeNull();
    await handle.dispose();
    expect(cleaned).toBe(1);
  });

  test("recovers a persisted pending edit after a restart", async () => {
    const output = transport();
    const store = createMemoryStore();
    const first = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await first.mount(counter(), {
      state: { count: 0, visible: true },
      ownerId: "owner",
      durable: true,
      transport: output.io,
    });
    output.fail(true);
    await expect(handle.setState((set) => set("count", 5))).rejects.toThrow("Discord unavailable");
    expect(handle.state.count).toBe(5);
    await first.detach();
    output.fail(false);
    const second = new ViewManager({ state: store, edit: output.io.edit });
    const restored = await second.restore(handle.id, counter());
    expect(JSON.stringify(output.sent.at(-1))).toContain("**Counter:** 5 / 10");
    await second.dispatch(interaction(actionId(output.sent.at(-1)!, "increment")).interaction);
    expect(restored?.state.count).toBe(6);
    await second.detach();
  });

  test("rejects invalid rendered state before saving it", async () => {
    const output = transport();
    const store = createMemoryStore();
    const views = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await views.mount(oversized(), {
      state: { text: "Valid" },
      shared: true,
      transport: output.io,
    });
    await expect(handle.setState((set) => set("text", "x".repeat(4001)))).rejects.toThrow(
      "4,000 characters",
    );
    expect(handle.state.text).toBe("Valid");
    expect(await store.get(`harmonia:view:${handle.id}`)).toContain('"text":"Valid"');
    await handle.dispose();
  });

  test("acknowledges queued actions before the first handler finishes", async () => {
    const output = transport();
    const gate = Promise.withResolvers<void>();
    const views = new ViewManager({ state: createMemoryStore(), edit: output.io.edit });
    const handle = await views.mount(slowCounter(gate.promise), {
      state: { count: 0 },
      shared: true,
      transport: output.io,
    });
    const id = actionId(output.sent[0]!, "slow");
    const first = interaction(id);
    const second = interaction(id);
    const tasks = [views.dispatch(first.interaction), views.dispatch(second.interaction)];
    await Bun.sleep(0);
    expect(first.fixture.deferred).toBe(true);
    expect(second.fixture.deferred).toBe(true);
    gate.resolve();
    await Promise.all(tasks);
    expect(handle.state.count).toBe(1);
    await handle.dispose();
  });

  test("renders all select kinds and validates submitted values", async () => {
    const output = transport();
    const views = new ViewManager({ state: createMemoryStore(), edit: output.io.edit });
    const handle = await views.mount(selects(), {
      state: { value: "Choose" },
      shared: true,
      transport: output.io,
    });
    const id = actionId(output.sent[0]!, "choose");
    await views.dispatch(interaction(id, "owner", 3, ["forged"]).interaction);
    expect(handle.state.value).toBe("Choose");
    await views.dispatch(interaction(id, "owner", 3, ["two"]).interaction);
    expect(handle.state.value).toBe("two");
    await handle.dispose();
  });

  test("expires idle sessions with developer-supplied UI and native cleanup", async () => {
    const output = transport();
    const store = createMemoryStore();
    let cleaned = 0;
    const views = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await views.mount(
      expiring(() => cleaned++),
      { state: { count: 0, visible: true }, shared: true, transport: output.io },
    );
    await Bun.sleep(90);
    expect(cleaned).toBe(1);
    expect(JSON.stringify(output.sent.at(-1))).toContain("Expired");
    expect(await store.get(`harmonia:view:${handle.id}`)).toBeNull();
  });

  test("finishes from an action without deadlocking the instance queue", async () => {
    const output = transport();
    const store = createMemoryStore();
    let cleaned = 0;
    const views = new ViewManager({ state: store, edit: output.io.edit });
    const handle = await views.mount(
      finishable(() => cleaned++),
      { state: { count: 0 }, shared: true, transport: output.io },
    );
    await handle.setState({ count: 10 });
    const id = actionId(output.sent.at(-1)!, "finish");
    await views.dispatch(interaction(id).interaction);
    expect(JSON.stringify(output.sent.at(-1))).toContain("Done: 11");
    expect(cleaned).toBe(1);
    expect(await store.get(`harmonia:view:${handle.id}`)).toBeNull();
    const stale = interaction(id);
    await views.dispatch(stale.interaction);
    expect(JSON.stringify(stale.replies)).toContain("no longer available");
  });

  test("rolls state back if the store fails before the commit", async () => {
    const output = transport();
    const memory = createMemoryStore();
    let failing = false;
    const store = {
      ...memory,
      async set(key: string, value: string, lifetime: number | null) {
        if (failing) throw new Error("Store unavailable");
        await memory.set(key, value, lifetime);
      },
    };
    const views = new ViewManager({ state: store, edit: output.io.edit, onError: () => {} });
    const handle = await views.mount(counter(), {
      state: { count: 0, visible: true },
      shared: true,
      transport: output.io,
    });
    failing = true;
    await expect(handle.setState({ count: 9 })).rejects.toThrow("Store unavailable");
    expect(handle.state.count).toBe(0);
    expect(JSON.stringify(output.sent.at(-1))).toContain("**Counter:** 0 / 0");
    failing = false;
    await handle.setState({ count: 1 });
    expect(handle.state.count).toBe(1);
    await handle.dispose();
  });

  test("ignores foreign ids and refuses incompatible saved versions", async () => {
    const output = transport();
    const store = createMemoryStore();
    const views = new ViewManager({ state: store, edit: output.io.edit });
    expect(await views.dispatch(interaction("other:button").interaction)).toBe(false);
    const handle = await views.mount(counter(), {
      state: { count: 0, visible: true },
      shared: true,
      durable: true,
      transport: output.io,
    });
    await views.detach();
    const newer = new ViewManager({ state: store, edit: output.io.edit });
    expect(await newer.restore(handle.id, view({ ...counter(), version: 2 }))).toBeUndefined();
  });
});
