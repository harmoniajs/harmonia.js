import {
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
  Locale,
  type APIAttachment,
  type APIInteractionDataResolvedChannel,
  type APIMessage,
  type APIRole,
  type APIUser,
} from "discord-api-types/v10";
import type {
  TestAttachment,
  TestChannel,
  TestMessage,
  TestRole,
  TestSender,
  TestUser,
} from "../test-bot.js";
import { permissionBits } from "./serialize-command.js";

export type TestServer = ReturnType<typeof createTestServer>;

const discordEpoch = 1_420_070_400_000;
let created = 0n;

/** Creates an ID. Discord.js reads the current time from it. */
export const snowflake = () => String((BigInt(Date.now() - discordEpoch) << 22n) + created++);

/** Creates the server that a test bot is in, and fills in what a test leaves out. */
export function createTestServer() {
  const ids = new Map<string, string>();
  const roles = new Map<string, APIRole>();

  /** The same name always gets the same ID, so a test can mention someone twice. */
  function identify(kind: string, givenId?: string, name = givenId ?? kind) {
    const key = `${kind}:${name}`;
    const id = givenId ?? ids.get(key) ?? snowflake();
    ids.set(key, id);
    return { id, name };
  }

  function user(given: TestUser = {}): APIUser {
    const { permissions: _permissions, roles: _roles, ...profile } = given;
    const { id, name: username } = identify("user", given.id, given.username);
    return { global_name: null, avatar: null, discriminator: "0", ...profile, id, username };
  }

  function role(given: TestRole): APIRole {
    const role = {
      color: 0,
      colors: { primary_color: 0, secondary_color: null, tertiary_color: null },
      hoist: false,
      managed: false,
      mentionable: false,
      permissions: "0",
      position: 1,
      flags: 0,
      ...given,
      ...identify("role", given.id, given.name),
    };
    roles.set(role.id, role);
    return role;
  }

  /** What the server knows about a user. Members get their permissions from their roles. */
  function member({ roles: given = [], permissions = [] }: TestUser = {}) {
    const all = given.map(role);
    if (permissions.length)
      all.push(role({ name: permissions.join(", "), permissions: permissionBits(permissions) }));
    const bits = all.reduce((bits, { permissions }) => bits | BigInt(permissions), 0n);
    return {
      roles: all.map(({ id }) => id),
      permissions: String(bits),
      joined_at: new Date().toISOString(),
      deaf: false,
      mute: false,
      flags: 0,
    };
  }

  function channel(given: TestChannel): APIInteractionDataResolvedChannel {
    const defaults = { type: ChannelType.GuildText, permissions: "0" };
    const identity = identify("channel", given.id, given.name ?? undefined);
    return { ...defaults, ...given, ...identity } as APIInteractionDataResolvedChannel;
  }

  function attachment(given: TestAttachment): APIAttachment {
    const { id = snowflake(), filename = "file" } = given;
    const url = `https://cdn.discordapp.com/attachments/${id}/${filename}`;
    return { size: 0, url, proxy_url: url, ...given, id, filename };
  }

  function message({ author, ...given }: TestMessage): APIMessage {
    return {
      id: snowflake(),
      channel_id: general.id,
      type: 0,
      content: "",
      timestamp: new Date().toISOString(),
      edited_timestamp: null,
      tts: false,
      mention_everyone: false,
      mentions: [],
      mention_roles: [],
      attachments: [],
      embeds: [],
      components: [],
      pinned: false,
      flags: 0,
      ...given,
      author: user(author),
    };
  }

  const id = snowflake();
  const bot = { ...user({ username: "bot" }), bot: true };
  const general = { id: snowflake(), type: ChannelType.GuildText, name: "general" } as const;
  const owner = user({ username: "owner" });
  role({ id, name: "@everyone" });
  // The bot can do everything, so a test doesn't have to set up its permissions.
  const me = { ...member({ permissions: ["Administrator"] }), user: bot };

  /** The channel where the bot and a user send each other messages. */
  function directMessages(recipient: { readonly id: string }) {
    const { id } = identify("dm", undefined, recipient.id);
    return { id, type: ChannelType.DM, recipients: [recipient] } as const;
  }

  /** Who sent an interaction, and from where. */
  function origin({ as, dm }: TestSender) {
    const sender = user(as);
    if (dm) {
      const channel = directMessages(sender);
      return {
        context: InteractionContextType.BotDM,
        channel_id: channel.id,
        channel,
        user: sender,
        authorizing_integration_owners: { [ApplicationIntegrationType.GuildInstall]: "0" },
      };
    }
    return {
      context: InteractionContextType.Guild,
      channel_id: general.id,
      channel: { ...general, guild_id: id, permissions: "0" },
      guild_id: id,
      guild: { id, locale: Locale.EnglishUS, features: [] },
      guild_locale: Locale.EnglishUS,
      member: { ...member(as), user: sender },
      authorizing_integration_owners: { [ApplicationIntegrationType.GuildInstall]: id },
    };
  }

  return {
    id,
    bot,
    /** Every role that a test has mentioned. */
    roles,
    user,
    role,
    member,
    channel,
    attachment,
    message,
    directMessages,
    origin,
    /** The server as the Gateway sends it. */
    toJSON: () => ({
      id,
      name: "Server",
      owner_id: owner.id,
      preferred_locale: Locale.EnglishUS,
      features: [],
      channels: [general],
      members: [me],
      roles: [...roles.values()],
      emojis: [],
      stickers: [],
    }),
    botPermissions: me.permissions,
  };
}
