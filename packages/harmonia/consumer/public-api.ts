import {
  Harmonia,
  button,
  command,
  defineModule,
  event,
  option,
  type StandardSchemaV1,
} from "harmonia.js";
import { deployCommands, type DeploymentScope } from "harmonia.js/deployment";
import { ChannelType } from "harmonia.js/enums";
import { defineI18n, defineLocale, type I18n } from "harmonia.js/i18n";
import type { ViewContext } from "harmonia.js/integrations";
import { createFileStore } from "harmonia.js/stores/file";
import { createMemcachedStore, type MemcachedStoreClient } from "harmonia.js/stores/memcached";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { createRedisStore, type RedisStoreClient } from "harmonia.js/stores/redis";
import { testBot, type TestUser } from "harmonia.js/testing";
import type { GuildMember } from "discord.js";
import * as ui from "harmonia.js/ui";

const stringSchema: StandardSchemaV1<string> = {
  "~standard": {
    version: 1,
    vendor: "fixture",
    validate: (value) =>
      String(value) === value ? { value } : { issues: [{ message: "string" }] },
  },
};

const action = button({
  id: "fixture:action",
  state: stringSchema,
  run({ state }) {
    const value: string = state;
    return value;
  },
});

const ping = command({
  name: "ping",
  description: "Ping",
  options: {
    text: option.string("Text"),
    channel: option.channel("Channel", { channelTypes: [ChannelType.GuildText] }),
  },
  async run({ api, options }) {
    const { id } = await api.channels.createMessage(options.channel.id, { content: "Hi!" });
    await api.rest.put(`/messages/${id}/pong`, { reason: options.text });
    if (options.channel.type !== ChannelType.GuildText) return "Pick a text channel.";
    const button = action({ label: options.text, state: options.text });
    return { content: options.text, components: [ui.row(button)] };
  },
});

const joined = event({
  type: "guildMemberAdd",
  async run({ api, bot, log }, member) {
    const { id }: GuildMember = member;
    log.info({ id }, "joined");
    await api.guilds.addRoleToMember(member.guild.id, id, "3");
    await bot.dm(id, `Welcome to ${member.guild.name}!`);
  },
});
const edited = event({
  type: "messageUpdate",
  run: ({ bot }, before, after) => bot.send(before.channelId, after.content),
});
// @ts-expect-error A typo in an event
event({ type: "guildMemberJoin", run() {} });
// @ts-expect-error There's nobody to reply to
event({ type: "guildMemberAdd", run: () => "Welcome!" });

const en = defineLocale({ pong: "Pong, {name}!" });
export const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": en } });
const translations: I18n<{ pong: "Pong, {name}!" }> = i18n;
translations.t("de", "pong", { name: "Sam" });

const app = new Harmonia({
  state: createMemoryStore(),
  modules: [defineModule({ commands: [ping], components: [action], events: [joined, edited] })],
  i18n,
});

declare const redis: RedisStoreClient;
createRedisStore(redis);
const file = createFileStore({ file: "state.sqlite", busyTimeoutMs: 100 });
file.close();
declare const memcached: MemcachedStoreClient;
createMemcachedStore(memcached);

const scope: DeploymentScope = "global";
void deployCommands({ app, applicationId: "application", token: "token", scope });

const mod: TestUser = { username: "alex", permissions: ["BanMembers"] };
const bot = testBot({ modules: app.modules, locale: "de", onRequest: ({ body }) => body });
const reply = await bot.command("ping", { text: "Hi", channel: { name: "general" } }, { as: mod });
const answer: string = (await reply.click("Hi", { as: { id: "1" } })).content;
await reply.select("Pick", [mod, { name: "Mods" }]);
await bot.event("guildMemberAdd", { user: mod, nick: "Alex" });
// @ts-expect-error Discord doesn't send this
await bot.event("guildMemberAdd", { nickname: "Alex" });
await bot.client.destroy();
// @ts-expect-error A typo in a permission
await bot.command("ping", {}, { as: { permissions: ["BanMember"] } });
export function onClick({ bot, ...context }: ViewContext) {
  // @ts-expect-error Only HTTP has an `env`
  void context.env;
  return bot.send("7", "Clicked!");
}
export { answer };
