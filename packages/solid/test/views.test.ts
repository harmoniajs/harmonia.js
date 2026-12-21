import { expect, test } from "bun:test";
import type { ButtonInteraction } from "discord.js";
import { send } from "../src/discord.js";
import { Button, Container, Divider, Message, Text, durable, render } from "../src/index.js";
import { storeKey } from "../src/record.js";
import { discord } from "./discord.js";
import {
  background,
  counter,
  formatting,
  invalidLayout,
  media,
  selects,
  slowCounter,
  oversized,
  staticCleanup,
  finishable,
} from "./fixtures.js";

const initial = { count: 0, visible: true };

test("mounting over an existing message clears its old content and embeds", async () => {
  const updated = Promise.withResolvers<object>();
  const interaction = {
    channelId: "1",
    message: { id: "2" },
    isMessageComponent: () => true,
    update: async (payload: Parameters<typeof send>[1]): Promise<any> => updated.resolve(payload),
  } as ButtonInteraction;
  const payload = render(() => "Hello");
  expect(await send({ interaction, update: true }, payload)).toEqual({
    channelId: "1",
    messageId: "2",
  });
  expect(await updated.promise).toEqual({ ...payload, content: null, embeds: [] });
});

test("renders a bare container and rejects malformed components from JavaScript", () => {
  expect(
    render(() => Container({ accentColor: "#5865f2", children: Text({ children: "**Hello**" }) })),
  ).toEqual({
    components: [
      { type: 17, accent_color: 0x5865f2, components: [{ type: 10, content: "**Hello**" }] },
    ],
    flags: 32768,
    allowedMentions: { parse: [] },
    files: undefined,
  });
  expect(() => render(() => Button({ onClick() {}, children: "Click" }))).toThrow(
    "controls need a view",
  );
  expect(() =>
    render(() =>
      Message({ children: "Hello", allowedMentions: JSON.parse('{"parse":["invalid"]}') }),
    ),
  ).toThrow("Message: invalid allowedMentions.parse");
  expect(() => render(() => Divider(JSON.parse('{"line":"yes"}')))).toThrow(
    "Divider: line must be a boolean",
  );
});

test("disposes static roots, checks nesting, and passes through attachments", () => {
  let cleaned = false;
  render(() =>
    staticCleanup(() => {
      cleaned = true;
    }),
  );
  expect(cleaned).toBe(true);
  expect(() => render(invalidLayout)).toThrow("Message > Text > Row");
  const payload = render(media);
  expect(payload.files).toHaveLength(1);
  expect(payload.allowedMentions).toEqual({ parse: [] });
  expect(JSON.stringify(payload)).toContain('"file":{"url":"attachment://report.txt"}');
});

test("compiles real JSX and mixes formatting helpers with raw Markdown", () => {
  const json = JSON.stringify(render(formatting));
  expect(json).toContain("## Counter\\n**Value:** 2 **raw**");
  expect(json).toContain("``a`b``");
  expect(json).toContain("1. One\\n2. Two");
  expect(json).toContain("https://example.com/a%28b%29");
  expect(json).toContain("<t:0:R>");
});

test("checks ownership, channel and message before invoking a control", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  const stranger = bot.click();
  stranger.interaction.user.id = "stranger";
  await stranger.dispatch();
  expect(stranger.replies[0]?.content).toContain("belongs to someone else");
  const wrongChannel = bot.click();
  wrongChannel.interaction.channelId = "other";
  await wrongChannel.dispatch();
  const wrongMessage = bot.click();
  wrongMessage.interaction.message.id = "other";
  await wrongMessage.dispatch();
  expect(handle.state.count).toBe(0);
  expect(bot.sent).toHaveLength(1);
});

test("serializes clicks and keeps memos, conditional controls and state in sync", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial, { shared: true }));
  const first = bot.click();
  first.interaction.user.id = "another";
  const second = bot.click();
  await Promise.all([first.dispatch(), second.dispatch()]);
  expect(first.interaction.deferred).toBe(false);
  expect(second.replies[0]?.content).toContain("Try again");
  expect(handle.state.count).toBe(1);
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  expect(bot.sent).toHaveLength(2);
  await handle.setState((draft) => {
    draft.count = 4;
  });
  expect(handle.state.count).toBe(4);
  await bot.click(bot.id(2)).dispatch();
  expect(handle.state.count).toBe(4);
  expect(bot.errors).toHaveLength(1);
  await bot.click(bot.id(1)).dispatch();
  expect(handle.state.visible).toBe(false);
  expect(bot.json()).not.toContain("custom_id");
  await handle.setState((draft) => {
    draft.visible = true;
  });
  expect(bot.json()).toContain("custom_id");
});

test("concurrent restores share one Solid root and use its new handlers", async () => {
  let cleaned = 0;
  const definition = counter(() => cleaned++);
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await handle.setState((draft) => draft.count++);
  const id = bot.id();
  const restarted = counter();
  await bot.restart([restarted]);
  expect(cleaned).toBe(1);
  const [one, two] = await Promise.all([
    bot.get(restarted, handle.id),
    bot.get(restarted, handle.id),
  ]);
  expect(one).toBe(two);
  expect(one?.state.count).toBe(1);
  await bot.click(id).dispatch();
  expect(one?.state.count).toBe(2);
  await one?.end();
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("batches live list and accessory changes and disposes after a failed final edit", async () => {
  await using bot = discord();
  let update = (_value: number[]) => {};
  let cleaned = 0;
  const handle = await bot.mount(
    background(
      (write) => {
        update = write;
      },
      () => cleaned++,
    ),
    true,
  );
  update([3]);
  update([3, 4, 5]);
  await Bun.sleep(0);
  expect(bot.sent).toHaveLength(2);
  expect(bot.json()).toContain('"content":"5"');
  expect(bot.json()).toContain("https://example.com/3.png");
  bot.failure.edit = true;
  await expect(handle.end(formatting)).rejects.toThrow("Discord unavailable");
  await handle.end();
  expect(cleaned).toBe(1);
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
});

test("recovers a pending edit after a restart", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  bot.failure.edit = true;
  await expect(
    handle.setState((draft) => {
      draft.count = 5;
    }),
  ).rejects.toThrow("Discord unavailable");
  expect(handle.state.count).toBe(5);
  await bot.restart();
  bot.failure.edit = false;
  const restored = await bot.get(definition, handle.id);
  expect(bot.json()).toContain("**Counter:** 5 / 10");
  await bot.click().dispatch();
  expect(restored?.state.count).toBe(6);
});

test("retries a failed live edit without running its handler twice", async () => {
  await using bot = discord();
  await bot.mount(slowCounter(Promise.resolve()));
  bot.failure.edit = true;
  await bot.click().dispatch();
  expect(bot.json()).toContain("Wait 0");
  bot.failure.edit = false;
  const retry = bot.click();
  await retry.dispatch();
  expect(bot.json()).toContain("Wait 1");
  expect(retry.replies[0]?.content).toContain("Try again");
  await bot.click().dispatch();
  expect(bot.json()).toContain("Wait 2");
});

test("waits for the initial reply before delivering a newer render", async () => {
  await using bot = discord();
  const gate = Promise.withResolvers<void>();
  let update = (_value: number[]) => {};
  const pending = bot.mount(
    background(
      (write) => {
        update = write;
      },
      () => {},
    ),
    false,
    gate.promise,
  );
  await Bun.sleep(0);
  update([8]);
  await Bun.sleep(0);
  expect(bot.sent).toHaveLength(1);
  gate.resolve();
  await pending;
  await Bun.sleep(0);
  expect(bot.sent).toHaveLength(2);
  expect(bot.json()).toContain('"content":"8"');
});

test("rolls back a render error before persisting invalid state", async () => {
  const definition = oversized();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ text: "Valid" }));
  await expect(
    handle.setState((draft) => {
      draft.text = "x".repeat(4001);
    }),
  ).rejects.toThrow("4,000 characters");
  expect(handle.state.text).toBe("Valid");
  expect(await bot.store.get(storeKey(handle.id))).toContain('"text":"Valid"');
  await handle.setState((draft) => {
    draft.text = "Fixed";
  });
  expect(bot.json()).toContain("Fixed");
});

test("acknowledges slow and queued clicks before their response deadlines", async () => {
  await using bot = discord();
  const gate = Promise.withResolvers<void>();
  await bot.mount(slowCounter(gate.promise));
  const first = bot.click();
  const second = bot.click();
  first.interaction.createdTimestamp -= 2500;
  second.interaction.createdTimestamp -= 2500;
  const tasks = [first.dispatch(), second.dispatch()];
  await Bun.sleep(10);
  gate.resolve();
  expect(first.interaction.deferred).toBe(true);
  expect(second.interaction.deferred).toBe(true);
  await Promise.all(tasks);
  expect(bot.json()).toContain("Wait 1");
  expect(second.replies[0]?.content).toContain("Try again");
});

test("checks select type, bounds, choices and disabled controls", async () => {
  await using bot = discord();
  await bot.mount(selects());
  expect(bot.last().components).toHaveLength(6);
  const id = bot.id();
  await bot.click(id, 2).dispatch();
  await bot.click(id, 3, ["forged"]).dispatch();
  await bot.click(id, 3, ["one", "two"]).dispatch();
  await bot.click(bot.id(1), 5, ["123"]).dispatch();
  expect(bot.sent).toHaveLength(1);
  await bot.click(id, 3, ["two"]).dispatch();
  expect(bot.last().components[0]).toEqual({ type: 10, content: "two" });
});

test("a handler can end its own view with the latest state", async () => {
  let cleaned = 0;
  const definition = finishable(() => cleaned++);
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ count: 10 }));
  const id = bot.id();
  await bot.click(id).dispatch();
  expect(bot.json()).toContain("Done: 11");
  expect(cleaned).toBe(1);
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
  const stale = bot.click(id);
  await stale.dispatch();
  expect(stale.replies[0]?.content).toContain("no longer available");
});

test("rolls state back if storage fails before delivery", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  bot.failure.store = true;
  await expect(
    handle.setState((draft) => {
      draft.count = 9;
    }),
  ).rejects.toThrow("Store unavailable");
  expect(handle.state.count).toBe(0);
  expect(bot.json()).toContain("**Counter:** 0 / 0");
  bot.failure.store = false;
  await handle.setState((draft) => draft.count++);
  expect(handle.state.count).toBe(1);
});

test("disables orphaned controls if the first save fails", async () => {
  let cleaned = 0;
  const definition = counter(() => cleaned++);
  await using bot = discord([definition]);
  bot.failure.store = true;
  await expect(bot.mount(definition(initial))).rejects.toThrow("Store unavailable");
  expect(bot.json()).toContain('"disabled":true');
  expect(cleaned).toBe(1);
});

test("ignores foreign IDs and refuses incompatible versions or invalid mounts", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  expect(await bot.click("other:button").dispatch()).toBe(false);
  await expect(bot.mount(counter()(initial))).rejects.toThrow("Register counter");
  await expect(bot.mount(definition(initial), true)).rejects.toThrow("public message");
  const handle = await bot.mount(definition(initial));
  const newer = durable({ ...definition, version: 2 });
  await bot.restart([newer]);
  expect(await bot.get(newer, handle.id)).toBeUndefined();
});

test("changed layouts refresh the message before accepting new actions", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  await bot.mount(definition(initial));
  const click = bot.click();
  const changed = durable({ ...definition, render: () => "Controls removed" });
  await bot.restart([changed]);
  await click.dispatch();
  expect(bot.json()).toContain("Controls removed");
  expect(click.replies[0]?.content).toContain("Try again");
});
