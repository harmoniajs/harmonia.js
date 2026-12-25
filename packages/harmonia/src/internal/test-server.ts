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
  type LocaleString,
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

/** Discord only sends someone's language with their interactions. */
type User = Omit<APIUser, "locale">;

const discordEpoch = 1_420_070_400_000;
let created = 0n;

/** Creates an ID. Discord.js reads the current time from it. */
export const snowflake = () => String((BigInt(Date.now() - discordEpoch) << 22n) + created++);

const threadTypes = new Set([
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
]);

export const isThread = ({ type }: { readonly type: ChannelType }) => threadTypes.has(type);

/**
 * Creates the server that a test bot is in, and fills in what a test leaves out.
 *
 * @param locale - The language of the server, and of everyone who doesn't have their own.
 */
export function createTestServer(locale: LocaleString = Locale.EnglishUS) {
  const id = snowflake();
  const ids = new Map<string, string>();
  const users = new Map<string, User>();
  const roles = new Map<string, APIRole>();
  const channels = new Map<string, APIInteractionDataResolvedChannel>();
  /** Who the bot has direct messages with, by the ID of the channel. */
  const recipients = new Map<string, User>();
  /** The IDs of the users who don't accept direct messages. */
  const closed = new Set<string>();

  /** The same name always gets the same ID, so a test can mention someone twice. */
  function identify(kind: string, givenId?: string, name = givenId ?? kind) {
    const key = `${kind}:${name}`;
    const id = givenId ?? ids.get(key) ?? snowflake();
    ids.set(key, id);
    return { id, name };
  }

  function user(given: TestUser = {}): User {
    const { permissions: _permissions, roles: _roles, locale: _locale, dms, ...profile } = given;
    const { id, name: username } = identify("user", given.id, given.username);
    if (dms === false) closed.add(id);
    if (dms) closed.delete(id);
    const defaults = { global_name: null, avatar: null, discriminator: "0" };
    const user = { ...defaults, ...profile, id, username };
    users.set(id, user);
    return user;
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

  function channel(given: TestChannel) {
    const identity = identify("channel", given.id, given.name ?? undefined);
    const known = channels.get(identity.id);
    const type = given.type ?? known?.type ?? ChannelType.GuildText;
    const defaults = { guild_id: id, permissions: "0", ...(isThread({ type }) && newThread()) };
    const settings = { ...defaults, ...known, ...given, ...identity, type };
    const channel = settings as APIInteractionDataResolvedChannel;
    channels.set(channel.id, channel);
    return channel;
  }

  const newThread = () => ({
    parent_id: general.id,
    thread_metadata: {
      archived: false,
      archive_timestamp: new Date().toISOString(),
      auto_archive_duration: 1440,
      locked: false,
    },
  });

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

  const bot = { ...user({ username: "bot" }), bot: true };
  const general = channel({ name: "general" });
  const owner = user({ username: "owner" });
  role({ id, name: "@everyone" });
  // The bot can do everything, so a test doesn't have to set up its permissions.
  const me = { ...member({ permissions: ["Administrator"] }), user: bot };

  /** The channel where the bot and a user send each other messages. */
  function directMessages(userId: string) {
    const recipient = users.get(userId) ?? user({ id: userId });
    const { id } = identify("dm", undefined, userId);
    recipients.set(id, recipient);
    return { id, type: ChannelType.DM, recipients: [recipient] } as const;
  }

  /** Whether the bot can send messages to a channel. */
  function accepts(channelId: string) {
    const recipient = recipients.get(channelId);
    return !recipient || !closed.has(recipient.id);
  }

  /** Finds a channel. Without knowing more about it, it's a text channel. */
  function find(channelId: string) {
    const recipient = recipients.get(channelId);
    if (recipient) return directMessages(recipient.id);
    return channels.get(channelId) ?? channel({ id: channelId });
  }

  /** Who sees a message that isn't a reply, and where. */
  function audience({ channel_id: id }: APIMessage): TestSender {
    const recipient = recipients.get(id);
    return recipient ? { as: recipient, dm: true } : { channel: channels.get(id) ?? { id } };
  }

  /** Who sent an interaction, and from where. */
  function origin({ as, dm, channel: given = general }: TestSender) {
    const sender = user(as);
    const settings = { locale: as?.locale ?? locale };
    if (dm) {
      const channel = directMessages(sender.id);
      return {
        ...settings,
        context: InteractionContextType.BotDM,
        channel_id: channel.id,
        channel,
        user: sender,
        authorizing_integration_owners: { [ApplicationIntegrationType.GuildInstall]: "0" },
      };
    }
    const place = channel(given);
    return {
      ...settings,
      context: InteractionContextType.Guild,
      channel_id: place.id,
      channel: place,
      guild_id: id,
      guild: { id, locale, features: [] },
      guild_locale: locale,
      member: { ...member(as), user: sender },
      authorizing_integration_owners: { [ApplicationIntegrationType.GuildInstall]: id },
    };
  }

  return {
    id,
    bot,
    /** Every role that a test has mentioned. */
    roles,
    /** Every channel that a test has mentioned, and every thread that the bot has started. */
    channels,
    user,
    role,
    member,
    channel,
    attachment,
    message,
    directMessages,
    accepts,
    find,
    audience,
    origin,
    /** The server as the Gateway sends it. */
    toJSON: () => ({
      id,
      name: "Server",
      owner_id: owner.id,
      preferred_locale: locale,
      features: [],
      channels: [...channels.values()].filter((channel) => !isThread(channel)),
      threads: [...channels.values()].filter(isThread),
      members: [me],
      roles: [...roles.values()],
      emojis: [],
      stickers: [],
    }),
    botPermissions: me.permissions,
  };
}
