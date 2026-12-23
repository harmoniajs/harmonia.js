import { expect, test } from "bun:test";
import { ComponentType } from "discord.js";
import { z } from "zod";
import {
  channelSelect,
  mentionableSelect,
  roleSelect,
  stringSelect,
  userSelect,
} from "../src/index.js";
import { gatewayDiscord, member, replied, repliedPrivately, user } from "./gateway-discord.js";

const role = (id: string) => ({ id, name: `role${id}`, permissions: "0", position: 1, color: 0 });
const channel = (id: string) => ({ id, type: 0, name: `channel${id}`, permissions: "0" });
const users = { "21": user("21"), "22": user("22") };
const roles = { "31": role("31"), "32": role("32") };

/** Says which Discord.js structure each pick became. */
const describe = (values: { id: string }[]) =>
  values.map((value) => `${value.constructor.name} ${value.id}`).join(", ");

test("a string select validates and transforms each value, in the order picked", async () => {
  const sizes = stringSelect({
    id: "sizes",
    value: z.enum(["small", "large"]).transform((size) => size.toUpperCase()),
    run: ({ values }) => values.join(", "),
  });
  const bot = await gatewayDiscord({ modules: [{ components: [sizes] }] });
  const { custom_id } = await sizes.make({
    shared: true,
    options: [
      { label: "Small", value: "small" },
      { label: "Large", value: "large" },
    ],
  });
  const type = ComponentType.StringSelect;

  expect(await bot.click(custom_id, { type, values: ["large", "small"] })).toMatchObject([
    replied("LARGE, SMALL"),
  ]);
  expect(await bot.click(custom_id, { type, values: ["small", "huge"] })).toMatchObject([
    repliedPrivately("Something went wrong."),
  ]);
});

test("a user select gives users outside a server", async () => {
  const invite = userSelect({ id: "invite", run: ({ values }) => describe(values) });
  const bot = await gatewayDiscord({ modules: [{ components: [invite] }] });
  const { custom_id } = await invite.make({ shared: true });

  const picked = await bot.click(custom_id, {
    type: ComponentType.UserSelect,
    values: ["22", "21"],
    resolved: { users },
  });

  expect(picked).toMatchObject([replied("User 22, User 21")]);
});

test("a user select gives members for people in the server and users for the rest", async () => {
  const invite = userSelect({ id: "invite", run: ({ values }) => describe(values) });
  const bot = await gatewayDiscord({ modules: [{ components: [invite] }] });
  const { custom_id } = await invite.make({ shared: true });

  const picked = await bot.click(custom_id, {
    guild: true,
    type: ComponentType.UserSelect,
    values: ["22", "21"],
    resolved: { users, members: { "21": member } },
  });

  expect(picked).toMatchObject([replied("User 22, GuildMember 21")]);
});

test("a role select gives roles in the order picked", async () => {
  const grant = roleSelect({ id: "grant", run: ({ values }) => describe(values) });
  const bot = await gatewayDiscord({ modules: [{ components: [grant] }] });
  const { custom_id } = await grant.make({ shared: true });

  const picked = await bot.click(custom_id, {
    guild: true,
    type: ComponentType.RoleSelect,
    values: ["32", "31"],
    resolved: { roles },
  });

  expect(picked).toMatchObject([replied("Role 32, Role 31")]);
});

test("a channel select gives channels in the order picked", async () => {
  const announce = channelSelect({
    id: "announce",
    run: ({ values }) => values.map(({ id }) => `<#${id}>`).join(" "),
  });
  const bot = await gatewayDiscord({ modules: [{ components: [announce] }] });
  const { custom_id } = await announce.make({ shared: true });

  const picked = await bot.click(custom_id, {
    type: ComponentType.ChannelSelect,
    values: ["42", "41"],
    resolved: { channels: { "41": channel("41"), "42": channel("42") } },
  });

  expect(picked).toMatchObject([replied("<#42> <#41>")]);
});

test("a mentionable select gives roles, users and members in the order picked", async () => {
  const notify = mentionableSelect({ id: "notify", run: ({ values }) => describe(values) });
  const bot = await gatewayDiscord({ modules: [{ components: [notify] }] });
  const { custom_id } = await notify.make({ shared: true });

  const picked = await bot.click(custom_id, {
    guild: true,
    type: ComponentType.MentionableSelect,
    values: ["31", "22", "21"],
    resolved: { users, members: { "21": member }, roles },
  });

  expect(picked).toMatchObject([replied("Role 31, User 22, GuildMember 21")]);
});

test("a pick that Discord didn't resolve is handled as an error", async () => {
  const grant = roleSelect({ id: "grant", run: ({ values }) => describe(values) });
  const bot = await gatewayDiscord({ modules: [{ components: [grant] }] });
  const { custom_id } = await grant.make({ shared: true });

  const picked = await bot.click(custom_id, { type: ComponentType.RoleSelect, values: ["99"] });

  expect(picked).toMatchObject([repliedPrivately("Something went wrong.")]);
  expect(bot.logged[0]?.error.message).toBe("Discord did not resolve role 99");
});
