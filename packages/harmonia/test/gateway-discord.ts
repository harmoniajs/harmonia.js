import { ChannelType, Client, ComponentType, SnowflakeUtil } from "discord.js";
import {
  Harmonia,
  button,
  command,
  messageCommand,
  userCommand,
  type AnyGuard,
  type HarmoniaConfig,
  type HarmoniaModule,
} from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { errorLog } from "./error-log.js";
import { submitted, type Submission } from "./modal-submission.js";

interface Call {
  method: string;
  /** `/callback` is the first response, `""` a follow-up. */
  path: string;
  body?: any;
  /** Whether it asks Discord to show the message only to the user. */
  private: boolean;
}

interface Sender {
  user?: string;
  /** Sends the interaction from a server that the client has cached. */
  guild?: boolean;
}

interface CommandData extends Sender {
  options?: object[];
  resolved?: object;
}

interface ComponentData extends Sender {
  /** The message that the component is on. Replies are `50`. */
  on?: string;
  /** That message's flags, such as `64` for a private one. */
  flags?: number;
  type?: ComponentType;
  values?: string[];
  resolved?: object;
}

export const user = (id: string) => ({ id, username: `u${id}`, discriminator: "0", avatar: null });

export const member = { roles: [], joined_at: "2026-01-01T00:00:00Z", permissions: "0" };

const message = (id: string, content = "") => ({
  id,
  channel_id: "3",
  author: user("9"),
  type: 0,
  content,
  timestamp: "2026-01-01T00:00:00Z",
  attachments: [],
  embeds: [],
  components: [],
  mentions: [],
  mention_roles: [],
});

/** Attaches an app to a real Discord.js client whose requests are recorded instead of sent. */
export async function gatewayDiscord(
  config: Pick<HarmoniaConfig, "modules" | "guards" | "onError"> &
    Partial<Pick<HarmoniaConfig, "state" | "logger">>,
) {
  const calls: Call[] = [];
  const { logged, warned, logger } = errorLog();
  const app = new Harmonia({
    state: createMemoryStore(),
    logger,
    ...config,
  });
  const client = new Client({
    intents: [],
    rest: {
      async makeRequest(url, init) {
        const [, path = ""] = decodeURIComponent(new URL(url).pathname).split("/tok");
        const body = init.body ? JSON.parse(String(init.body)) : undefined;
        const flags = (path === "/callback" ? body.data?.flags : body?.flags) ?? 0;
        calls.push({ method: String(init.method), path, body, private: (flags & 64) !== 0 });
        if (path !== "/callback") return Response.json(message("50"));
        if (!url.includes("with_response=true")) return new Response(null, { status: 204 });
        return Response.json({
          interaction: { id: "1", type: 2 },
          resource: { type: body.type, message: message("50") },
        });
      },
    },
  });
  // Discord.js doesn't type the internals that turn gateway payloads into real structures.
  const { actions, guilds } = client as unknown as {
    actions: { InteractionCreate: { handle(data: object): void } };
    guilds: { _add(data: object): void };
  };
  guilds._add({ id: "10", name: "Guild", channels: [], roles: [], members: [] });
  client.rest.setToken("token");
  const detach = await app.attach(client);

  /**
   * Returns the requests made by the time the app goes idle. The store and the requests are in
   * memory, so all of a dispatch's work is queued before the next turn of the event loop.
   */
  async function send(
    type: number,
    data: object,
    { user: id = "2", guild = false }: Sender,
    extra: object = {},
  ) {
    const start = calls.length;
    actions.InteractionCreate.handle({
      id: String(SnowflakeUtil.generate()),
      application_id: "1",
      token: "tok",
      version: 1,
      type,
      data,
      channel_id: "3",
      channel: guild
        ? { id: "3", type: ChannelType.GuildText, guild_id: "10", recipients: [] }
        : { id: "3", type: ChannelType.DM, recipients: [] },
      locale: "en-US",
      entitlements: [],
      authorizing_integration_owners: {},
      ...(guild ? { guild_id: "10", member: { ...member, user: user(id) } } : { user: user(id) }),
      ...extra,
    });
    await new Promise(setImmediate);
    return calls.slice(start);
  }

  const applicationCommand = (data: object, sender: Sender = {}) =>
    send(2, { id: "100", ...data }, sender);

  /** Posts a component or modal, and returns it with its ID. Everyone can use it. */
  async function sent<Component>(component: Component): Promise<Component> {
    await app.api.channels.createMessage("3", { components: [component as any] });
    return calls.pop()!.body.components[0];
  }

  return {
    app,
    detach,
    sent,
    calls,
    logged,
    warned,
    command: (name: string, { options, resolved, ...sender }: CommandData = {}) =>
      applicationCommand({ type: 1, name, options, resolved }, sender),
    userCommand: (name: string, target: string) =>
      applicationCommand({
        type: 2,
        name,
        target_id: target,
        resolved: { users: { [target]: user(target) } },
      }),
    messageCommand: (name: string, content = "") =>
      applicationCommand({
        type: 3,
        name,
        target_id: "8",
        resolved: { messages: { "8": message("8", content) } },
      }),
    click: (
      customId: string,
      {
        type = ComponentType.Button,
        on = "40",
        flags = 0,
        values,
        resolved,
        ...sender
      }: ComponentData = {},
    ) =>
      send(3, { custom_id: customId, component_type: type, values, resolved }, sender, {
        message: { ...message(on), flags },
      }),
    submit: (
      customId: string,
      fields: Submission,
      {
        fromMessage = false,
        resolved,
        ...sender
      }: Sender & { fromMessage?: boolean; resolved?: object } = {},
    ) =>
      send(
        5,
        { custom_id: customId, components: submitted(fields), resolved },
        sender,
        fromMessage ? { message: message("40") } : {},
      ),
  };
}

interface Handler {
  guards?: readonly AnyGuard[];
  defer?: boolean;
  ephemeral?: boolean;
  onError?: (context: { error: Error; interaction: any }) => any;
  run(context: any): any;
}

type Way = "slash command" | "user command" | "message command" | "button";

export const everyWay: Way[] = ["slash command", "user command", "message command", "button"];

/** A bot with one `refund` handler, which `refund()` reaches in the given way. */
export async function refundBot(
  way: Way,
  handler: Handler,
  module: Pick<HarmoniaModule, "guards" | "onError"> = {},
  app: Pick<HarmoniaConfig, "guards" | "onError"> = {},
) {
  const refundButton = button({ id: "refund", ...handler });
  const bot = await gatewayDiscord({
    ...app,
    modules: [
      {
        ...module,
        components: [refundButton],
        commands: [
          command({ name: "refund", description: "Refund an order", ...handler }),
          userCommand({ name: "refund", ...handler }),
          messageCommand({ name: "refund", ...handler }),
        ],
      },
    ],
  });
  const { custom_id } = await bot.sent(refundButton({ label: "Refund" }));
  const ways = {
    "slash command": () => bot.command("refund"),
    "user command": () => bot.userCommand("refund", "7"),
    "message command": () => bot.messageCommand("refund"),
    button: () => bot.click(custom_id),
  };

  return { bot, refund: ways[way] };
}

const callback = (type: number, data?: object) => ({
  method: "POST",
  path: "/callback",
  body: data ? { type, data } : { type },
});
const followUp = (content: string) => ({ method: "POST", path: "", body: { content } });

export const replied = (content: string) => ({ ...callback(4, { content }), private: false });
export const repliedPrivately = (content: string) => ({
  ...callback(4, { content }),
  private: true,
});
export const followedUp = (content: string) => ({ ...followUp(content), private: false });
export const followedUpPrivately = (content: string) => ({ ...followUp(content), private: true });
export const updated = (content: string) => ({ ...callback(7, { content }), private: false });
export const deferred = { ...callback(5), private: false };
export const deferredPrivately = { ...callback(5), private: true };
export const deferredUpdate = callback(6);
export const deletedReply = { method: "DELETE", path: "/messages/@original" };
/** An edit can't change who sees a message, so there is no private form. */
export const edited = (content: string) => ({
  method: "PATCH",
  path: "/messages/@original",
  body: { content },
});
