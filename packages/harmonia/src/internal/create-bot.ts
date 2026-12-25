import {
  ChannelType,
  RESTJSONErrorCodes,
  type RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";
import type { Api } from "../api.js";
import type { AnyMessage, BotActions } from "../bot-actions.js";
import {
  isViewResponse,
  type ViewHandle,
  type ViewMessage,
  type ViewMount,
  type ViewResponse,
} from "../integrations.js";
import type { RestFile } from "../rest.js";
import type { MessageTarget } from "../sent-message.js";
import { edited, type Upload } from "./discord-request.js";
import { wasThere } from "./rejection.js";
import { splitContent } from "./split-content.js";
import { isPrimitive } from "./values.js";

/** A message in Discord's format. */
export interface BotMessage {
  data: RESTPostAPIChannelMessageJSONBody;
  files: readonly Upload[];
}

type Body = RESTPostAPIChannelMessageJSONBody & { files?: RestFile[] };

/** What `bot` needs from the runtime. */
export interface BotRuntime<Message> {
  api: Api;
  /** Converts one of the runtime's messages to Discord's format. */
  read(message: Message | ViewMessage): BotMessage | Promise<BotMessage>;
  /** Starts a view. */
  mount<View extends ViewResponse>(view: View, context: ViewMount): Promise<ViewHandle<View>>;
}

/** Creates the `bot` that handlers receive. */
export function createBot<Message, Changes>({
  api,
  read,
  mount,
}: BotRuntime<Message | Changes>): BotActions<Message, Changes> {
  /** Sends a message in as many parts as it needs. */
  async function post(channelId: string, message: Message | ViewMessage) {
    const [first, ...rest] = split(await read(message));
    const { id } = await api.channels.createMessage(channelId, once(first));
    await fill(channelId, rest);
    return { channelId, messageId: id };
  }

  /** Sends what's left of a message, and returns the ID of the channel or thread. */
  async function fill(channelId: string, parts: readonly Body[]) {
    for (const part of parts) await api.channels.createMessage(channelId, once(part));
    return channelId;
  }

  /** Sends a view that no user opened. */
  function show<View extends ViewResponse>(channelId: string, view: View) {
    return mount(view, {
      userId: null,
      createdAt: Date.now(),
      ephemeral: false,
      send: (message) => post(channelId, message),
    });
  }

  function dm<View extends ViewResponse>(
    userId: string,
    view: View,
  ): Promise<ViewHandle<View> | undefined>;
  function dm(userId: string, message: Message): Promise<MessageTarget | undefined>;
  async function dm(userId: string, message: Message | ViewResponse) {
    checkId(userId, "a user");
    try {
      const { id } = await api.users.createDM(userId);
      return await (isViewResponse(message) ? show(id, message) : post(id, message));
    } catch (error) {
      if (isClosed(error)) return undefined;
      throw error;
    }
  }

  return {
    async send(channelId, message) {
      checkId(channelId, "a channel");
      return post(channelId, message);
    },
    dm,
    async edit(message, changes) {
      const target = locate(message);
      return wasThere(editMessage(api, target, await read(changes)));
    },
    async delete(message) {
      const { channelId, messageId } = locate(message);
      return wasThere(api.channels.deleteMessage(channelId, messageId));
    },
    async thread(place, options) {
      const settings = isPrimitive(options, "string") ? { name: options } : options;
      const { name, private: isPrivate, message } = settings;
      const parts = message === undefined ? [] : split(await read(message));

      if (!isPrimitive(place, "string")) {
        if (isPrivate) throw new Error("A thread under a message can't be private");
        const { channelId, messageId } = locate(place);
        const { id } = await api.channels.createThread(channelId, { name }, messageId);
        return fill(id, parts);
      }

      checkId(place, "a channel");
      if (isPrivate) {
        const type = ChannelType.PrivateThread;
        const { id } = await api.channels.createThread(place, { name, type });
        return fill(id, parts);
      }

      const { type: kind } = await api.channels.get(place);
      if (kind === ChannelType.GuildForum || kind === ChannelType.GuildMedia) {
        const [first, ...rest] = parts;
        if (!first) throw new Error("A post in a forum needs a `message`");
        const { id } = await api.channels.createForumThread(place, { name, message: first });
        return fill(id, rest);
      }

      const isNews = kind === ChannelType.GuildAnnouncement;
      const type = isNews ? ChannelType.AnnouncementThread : ChannelType.PublicThread;
      const { id } = await api.channels.createThread(place, { name, type });
      return fill(id, parts);
    },
    async mount(channelId, view) {
      checkId(channelId, "a channel");
      return show(channelId, view);
    },
  };
}

/** Edits a message, or throws if it's gone. */
export async function editMessage(
  api: Api,
  { channelId, messageId }: MessageTarget,
  { data, files }: BotMessage,
) {
  await api.channels.editMessage(channelId, messageId, { ...edited(data), files: uploads(files) });
}

/** Splits a message into ones that Discord accepts. Only its text can be too long for one. */
function split({ data, files }: BotMessage): [Body, ...Body[]] {
  const { allowed_mentions, flags } = data;
  const [content, ...rest] = splitContent(data.content);
  return [
    { ...data, content, files: uploads(files) },
    ...rest.map((content) => ({ content, allowed_mentions, flags })),
  ];
}

/** If Discord sent a message but the answer got lost, trying again doesn't send it twice. */
function once(body: Body): Body {
  if (body.nonce !== undefined) return body;
  return { ...body, nonce: crypto.randomUUID().slice(-25), enforce_nonce: true };
}

/** Over HTTP, `api` also uploads blobs. On Discord.js, there are none. */
const uploads = (files: readonly Upload[]) => [...files] as RestFile[];

/** Finds out where a message is. */
function locate(message: AnyMessage): MessageTarget {
  const channelId = "channel_id" in message ? message.channel_id : message.channelId;
  const messageId = "messageId" in message ? message.messageId : message.id;
  checkId(channelId, "a channel");
  checkId(messageId, "a message");
  return { channelId, messageId };
}

function checkId(id: unknown, kind: string) {
  if (/^\d+$/.test(String(id))) return;
  const shown = isPrimitive(id, "string") ? JSON.stringify(id) : String(id);
  throw new TypeError(`${shown} isn't ${kind} ID`);
}

/** Whether a user doesn't accept messages from the bot. */
function isClosed(error: unknown) {
  const { code } = Object(error);
  return (
    code === RESTJSONErrorCodes.CannotSendMessagesToThisUser ||
    code === RESTJSONErrorCodes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds
  );
}
