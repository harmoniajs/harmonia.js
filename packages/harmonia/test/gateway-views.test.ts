import { expect, test } from "bun:test";
import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  InteractionReplyOptions,
} from "discord.js";
import { field } from "../src/index.js";
import type { ViewMessage } from "../src/integrations.js";
import { gatewayClick, gatewayMount } from "../src/internal/gateway-views.js";

const message: ViewMessage = {
  flags: 32768,
  components: [{ type: 10, content: "Hello" }],
  allowedMentions: { parse: [] },
};

const refusal = async (reason: string) => `It ${reason}`;

interface Call {
  method: string;
  payload?: InteractionReplyOptions;
}

function button(age = 0) {
  const calls: Call[] = [];
  const record =
    (method: string) =>
    async (payload?: InteractionReplyOptions): Promise<any> => {
      calls.push({ method, payload });
      if (method === "deferUpdate") interaction.deferred = true;
    };
  const interaction = Object.assign({} as ButtonInteraction, {
    customId: "test:1",
    componentType: 2,
    user: { id: "user" },
    message: { id: "message", channelId: "channel", flags: { has: () => false } },
    createdTimestamp: Date.now() - age,
    deferred: false,
    replied: false,
    ephemeral: null,
    isMessageComponent: () => true,
    isModalSubmit: () => false,
    isAnySelectMenu: () => false,
    deferUpdate: record("deferUpdate"),
    editReply: record("editReply"),
    followUp: record("followUp"),
    reply: record("reply"),
    showModal: record("showModal"),
    update: record("update"),
  });
  return { calls, interaction };
}

test("mounting over an existing message clears its content and embeds", async () => {
  const { calls, interaction } = button();
  const mount = gatewayMount(interaction, { update: true });
  expect(await mount.send(message)).toEqual({ channelId: "channel", messageId: "message" });
  expect(calls[0]?.method).toBe("update");
  expect(calls[0]?.payload).toMatchObject({ ...message, content: null, embeds: [] });
});

test("mounting from a modal edits the message that opened it", async () => {
  const { calls, interaction } = button();
  const fromModal = { isMessageComponent: () => false, isModalSubmit: () => true };
  const modal = Object.assign(interaction, fromModal, { isFromMessage: () => true });
  await gatewayMount(modal, { update: true }).send(message);
  expect(calls.map(({ method }) => method)).toEqual(["update"]);
});

test("a private view can't answer a public deferral", async () => {
  const command = { deferred: true, ephemeral: false, user: { id: "user" } };
  const mount = gatewayMount(command as ChatInputCommandInteraction, { ephemeral: true });
  expect(() => mount.send(message)).toThrow("public deferral");
});

test("a quick click updates the message directly", async () => {
  const { calls, interaction } = button();
  const click = gatewayClick(interaction, refusal);
  await click.update(message);
  expect(click).toMatchObject({ customId: "test:1", userId: "user", values: [] });
  expect(calls.map(({ method }) => method)).toEqual(["update"]);
});

test("a slow click is deferred before Discord gives up, then edited", async () => {
  const { calls, interaction } = button(2500);
  const click = gatewayClick(interaction, refusal);
  await Bun.sleep(10);
  await click.update(message);
  await click.refuse("changed");
  expect(calls.map(({ method }) => method)).toEqual(["deferUpdate", "editReply", "followUp"]);
  expect(calls[2]?.payload).toMatchObject({ content: "It changed", flags: 64 });
});

test("a modal has the custom ID of its button, and has to open in time", async () => {
  const modal = { title: "Rename", fields: { name: field.text("New name") } };
  const { calls, interaction } = button();
  await gatewayClick(interaction, refusal).open(modal);
  expect(calls).toMatchObject([
    { method: "showModal", payload: { custom_id: "test:1", title: "Rename" } },
  ]);

  const late = button(2500);
  const click = gatewayClick(late.interaction, refusal);
  await Bun.sleep(10);
  await expect(click.open(modal)).rejects.toThrow("took too long to open a modal");
  expect(late.calls.map(({ method }) => method)).toEqual(["deferUpdate"]);
});
