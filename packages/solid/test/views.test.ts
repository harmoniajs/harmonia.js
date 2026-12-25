import { expect, test } from "bun:test";
import { z } from "zod";
import { Button, Container, Divider, Message, Text, durable, render, view } from "../src/index.js";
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
  settling,
} from "./fixtures.js";

const initial = { count: 0, visible: true };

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
  stranger.event.userId = "stranger";
  await stranger.dispatch();
  expect(stranger.replies).toEqual(["notYours"]);
  const wrongChannel = bot.click();
  wrongChannel.event.channelId = "other";
  await wrongChannel.dispatch();
  const wrongMessage = bot.click();
  wrongMessage.event.messageId = "other";
  await wrongMessage.dispatch();
  expect(handle.state.count).toBe(0);
  expect(bot.sent).toHaveLength(1);
});

test("serializes clicks and keeps memos, conditional controls and state in sync", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial, { shared: true }));
  const first = bot.click();
  first.event.userId = "another";
  const second = bot.click();
  await Promise.all([first.dispatch(), second.dispatch()]);
  expect(second.replies).toEqual(["changed"]);
  expect(handle.state.count).toBe(1);
  expect(bot.json()).toContain("**Counter:** 1 / 2");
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

test("a click repairs a message whose edit failed, even after a restart", async () => {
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
  const repair = bot.click();
  await repair.dispatch();
  expect(repair.replies).toEqual(["changed"]);
  expect(bot.json()).toContain("**Counter:** 5 / 10");
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 6 / 12");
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
  expect(retry.replies).toEqual(["changed"]);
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
    () => gate.promise,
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

test("checks select type, bounds, choices and disabled controls", async () => {
  await using bot = discord();
  await bot.mount(selects());
  expect(bot.last().components).toHaveLength(6);
  const id = bot.id();
  await bot.click(id, 2).dispatch();
  await bot.click(id, 3, ["forged"]).dispatch();
  await bot.click(id, 3, ["one", "two"]).dispatch();
  await bot.click(bot.id(1), 5, ["123"]).dispatch();
  expect(bot.last().components[0]).toEqual({ type: 10, content: "Choose" });
  await bot.click(id, 3, ["two"]).dispatch();
  expect(bot.last().components[0]).toEqual({ type: 10, content: "two" });
});

test("checks the IDs of controls", async () => {
  await using bot = discord();
  const mount = (...ids: string[]) =>
    bot.mount(view(() => ids.map((id) => Button({ id, onClick() {}, children: "Click" }))));
  await mount("a".repeat(50), "b");
  await expect(mount("a", "a")).rejects.toThrow('Button: another control has the ID "a"');
  await expect(mount("")).rejects.toThrow("Button: IDs can contain 1 to 50 characters");
  await expect(mount("a".repeat(51))).rejects.toThrow("Button: IDs can contain 1 to 50 characters");
});

test("a handler can end its own view with the latest state", async () => {
  let cleaned = 0;
  const definition = finishable(() => cleaned++);
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ count: 10 }));
  const late = bot.click();
  await bot.click().dispatch();
  expect(bot.json()).toContain("Done: 11");
  expect(cleaned).toBe(1);
  expect(await bot.store.get(storeKey(handle.id))).toBeNull();
  await late.dispatch();
  expect(late.replies).toEqual(["expired"]);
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

test("sends nothing if the first save fails", async () => {
  let cleaned = 0;
  const definition = counter(() => cleaned++);
  await using bot = discord([definition]);
  bot.failure.store = true;
  await expect(bot.mount(definition(initial))).rejects.toThrow("Store unavailable");
  expect(bot.sent).toEqual([]);
  expect(cleaned).toBe(1);
});

test("refuses unregistered definitions", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  await expect(bot.mount(counter()(initial))).rejects.toThrow("Register counter");
  const handle = await bot.mount(definition(initial));
  const renamed = durable({ ...definition, id: "counter-2" });
  await bot.restart([renamed]);
  expect(await bot.get(renamed, handle.id)).toBeUndefined();
});

test("a view with state that no longer fits is unavailable until the change is undone", async () => {
  const definition = counter();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  const strict = durable({
    ...definition,
    state: z.custom<typeof initial>(() => false, "Too old"),
  });
  await bot.restart([strict]);
  const click = bot.click();
  await click.dispatch();
  expect(click.replies).toEqual(["expired"]);
  expect(await bot.get(strict, handle.id)).toBeUndefined();
  const [error] = bot.errors as Error[];
  expect(error?.message).toBe("Saved state of view counter doesn't fit");
  expect(error?.cause).toEqual(new TypeError("Too old"));

  await bot.restart([definition]);
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 1 / 2");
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
  expect(click.replies).toEqual(["changed"]);
});

test("text that depends on more than state doesn't invalidate a restored view", async () => {
  let renders = 0;
  const definition = durable({
    ...counter(),
    id: "clock",
    render(state, setState) {
      return [`Render ${++renders}`, counter().render(state, setState)];
    },
  });
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(initial));
  await bot.restart();
  await bot.click().dispatch();
  expect(bot.json()).toContain("**Counter:** 1 / 2");
  expect((await bot.get(definition, handle.id))?.state.count).toBe(1);
});

test("a view that settles over several renders keeps its revision when restored", async () => {
  const definition = settling();
  await using bot = discord([definition]);
  await bot.mount(definition({ count: 0 }));
  expect(bot.json()).toContain("Ready 0");
  await bot.restart();
  await bot.click().dispatch();
  expect(bot.json()).toContain("Ready 1");
});
