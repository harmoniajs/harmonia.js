import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import {
  ComponentType,
  Events,
  MessageFlags,
  type Client,
  type InteractionReplyOptions,
  type InteractionUpdateOptions,
} from "discord.js";
import { Harmonia, button, command, ephemeral, guard, messageCommand, ui } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

async function dispatch(kind: "slash" | "message" | "button", privateDefer = false) {
  const action = button({
    id: "members",
    update: true,
    defer: privateDefer,
    guards: [guard(({ deny }) => deny(ephemeral("Members only")))],
    run: () => "unexpected",
  });
  const app = new Harmonia({
    state: createMemoryStore(),
    modules: [
      {
        components: [action],
        commands: [
          command({
            name: "test",
            description: "Test",
            defer: true,
            ephemeral: privateDefer,
            run: () => ephemeral("Private text"),
          }),
          messageCommand({
            name: "test",
            defer: true,
            run: () => ({ content: "Private text", flags: MessageFlags.Ephemeral }),
          }),
        ],
      },
    ],
  });
  const emitter = new EventEmitter();
  // SAFETY: Harmonia attaches only EventEmitter listeners for these commands.
  const detach = await app.attach(emitter as Client);
  const sent = Promise.withResolvers<void>();
  const calls: [string, InteractionReplyOptions][] = [];
  const fixture = {
    id: "1",
    user: { id: "2" },
    commandName: "test",
    customId: (await action.make({ label: "Members", shared: true })).custom_id,
    deferred: false,
    replied: false,
    isAutocomplete: () => false,
    isChatInputCommand: () => kind === "slash",
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => kind === "message",
    isMessageComponent: () => kind === "button",
    isButton: () => kind === "button",
    isRepliable: () => true,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null },
    get ephemeral() {
      return kind === "button" ? null : privateDefer;
    },
    async deferReply(data: InteractionReplyOptions) {
      calls.push(["deferReply", data]);
      fixture.deferred = true;
    },
    async deferUpdate() {
      calls.push(["deferUpdate", {}]);
      fixture.deferred = true;
    },
    async editReply(data: InteractionReplyOptions) {
      calls.push(["editReply", data]);
      fixture.replied = true;
      if (privateDefer || data.content === "Private text") sent.resolve();
    },
    async reply(data: InteractionReplyOptions) {
      calls.push(["reply", data]);
      sent.resolve();
    },
    async followUp(data: InteractionReplyOptions) {
      calls.push(["followUp", data]);
      sent.resolve();
    },
  };
  emitter.emit(Events.InteractionCreate, fixture);
  await sent.promise;
  await detach();
  return calls;
}

for (const kind of ["slash", "message"] as const) {
  test(`${kind}: finish the public deferral before sending private content`, async () => {
    const calls = await dispatch(kind);
    expect(calls.map(([method]) => method)).toEqual(["deferReply", "editReply", "followUp"]);
    expect(calls[1]?.[1]).toEqual({ content: "Responded privately." });
    expect(calls[2]?.[1]).toEqual({
      content: "Private text",
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  });
}

test("edits an already private deferral", async () => {
  const calls = await dispatch("slash", true);
  expect(calls.map(([method]) => method)).toEqual(["deferReply", "editReply"]);
  expect(calls[0]?.[1].flags).toBe(MessageFlags.Ephemeral);
  expect(calls[1]?.[1].content).toBe("Private text");
});

test("a private guard denial never updates a shared button message", async () => {
  const data: InteractionReplyOptions = {
    content: "Members only",
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  };
  expect(await dispatch("button")).toEqual([["reply", data]]);
  expect(await dispatch("button", true)).toEqual([
    ["deferUpdate", {}],
    ["followUp", data],
  ]);
});

test("clears content and embeds when an update switches to Components V2", async () => {
  const upgrade = button({
    id: "upgrade",
    update: true,
    run: () => ui.message({ type: ComponentType.TextDisplay, content: "Upgraded" }),
  });
  const app = new Harmonia({ state: createMemoryStore(), modules: [{ components: [upgrade] }] });
  const emitter = new EventEmitter();
  // SAFETY: Harmonia attaches only EventEmitter listeners for this button.
  const detach = await app.attach(emitter as Client);
  const updated = Promise.withResolvers<InteractionUpdateOptions>();
  emitter.emit(Events.InteractionCreate, {
    id: "1",
    user: { id: "2" },
    customId: (await upgrade.make({ label: "Upgrade", shared: true })).custom_id,
    deferred: false,
    replied: false,
    ephemeral: null,
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => false,
    isMessageComponent: () => true,
    isButton: () => true,
    isRepliable: () => true,
    update: async (data: InteractionUpdateOptions) => updated.resolve(data),
  });
  expect(await updated.promise).toMatchObject({
    content: null,
    embeds: [],
    flags: MessageFlags.IsComponentsV2,
  });
  await detach();
});
