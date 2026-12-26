import {
  Client,
  Events,
  GatewayDispatchEvents,
  GatewayIntentBits,
  GatewayOpcodes,
  Partials,
  type ClientOptions,
  type GatewayDispatchPayload,
} from "discord.js";
import { Harmonia, type HarmoniaConfig } from "./index.js";
import {
  createTestDiscord,
  readRequest,
  unanswered,
  type DiscordRequest,
} from "./internal/test-discord.js";
import { createTestServer, isThread, type TestServer } from "./internal/test-server.js";
import { onlyFor } from "./internal/translations.js";
import type { StateStore } from "./store.js";
import { createMemoryStore } from "./stores/memory.js";
import {
  createTestBot,
  type TestBot,
  type TestBotOptions,
  type TestEventData,
  type TestMessage,
  type TestUser,
} from "./test-bot.js";

export type {
  TestAttachment,
  TestBot,
  TestChannel,
  TestClick,
  TestEventData,
  TestFields,
  TestMessage,
  TestReply,
  TestRequest,
  TestRole,
  TestSender,
  TestUser,
  TestValue,
  TestValues,
} from "./test-bot.js";

/** Options for {@link testBot}. */
export interface TestBotConfig extends Omit<HarmoniaConfig, "state">, TestBotOptions {
  /**
   * Where components, views, cooldowns and tasks are saved.
   *
   * @defaultValue In memory.
   */
  readonly state?: StateStore;
}

type Dispatches = {
  [Payload in GatewayDispatchPayload as `${Payload["t"]}`]: Payload["d"];
};

/** The events that come from Discord. Both enums have the same keys for them. */
type EventKey = keyof typeof Events & keyof typeof GatewayDispatchEvents;

/** What Discord sends for each Discord.js event. */
type EventData = {
  [Key in EventKey as `${(typeof Events)[Key]}`]: Dispatches[`${(typeof GatewayDispatchEvents)[Key]}`];
};

/** A {@link TestBot} that runs on Discord.js. */
export interface GatewayTestBot extends TestBot<Harmonia> {
  /**
   * Sends an event through Discord.js, and waits until its handlers are done.
   *
   * @param type - The event, from Discord.js's `Events`.
   * @param data - What Discord sends, with what the handler reads. It's in the test's server unless
   * `guild_id` says otherwise.
   * @throws Error if nothing handles the event.
   *
   * @example
   * ```ts
   * await bot.event(Events.GuildMemberAdd, { user: { username: "sam" } });
   * expect(bot.messages[0]!.content).toStartWith("Welcome");
   * ```
   */
  event<Type extends keyof EventData>(
    type: Type,
    data: TestEventData<EventData[Type]>,
  ): Promise<void>;
  /** The bot's Discord.js client. It logs in when the test first uses the bot. */
  readonly client: Client;
}

/**
 * Definitions remember the last bot that registered them. Bots that share a store find each other's
 * components, so it doesn't matter which one that is.
 */
const shared = createMemoryStore();

/**
 * Creates a bot in a simulated Discord, to test commands and components without a token.
 *
 * @param config - The modules to test, and the app's guards and error handler if they matter.
 * @returns The bot. Its methods do what a user can do in Discord.
 *
 * @example
 * ```ts
 * test("greets people", async () => {
 *   const bot = testBot({ modules: [greetings] });
 *   const reply = await bot.command("greet", { name: "Sam" });
 *   expect(reply.content).toBe("Hello, Sam!");
 * });
 * ```
 */
export function testBot({
  state = shared,
  onRequest,
  locale,
  i18n,
  ...config
}: TestBotConfig): GatewayTestBot {
  for (const { components = [], tasks = [] } of config.modules)
    for (const definition of [...components, ...tasks]) definition.runtime = undefined;

  const app = new Harmonia({ ...config, i18n: i18n && onlyFor(config.modules, i18n), state });
  const server = createTestServer(locale);
  const discord = createTestDiscord(server, onRequest);
  const gateway = createGateway(server);
  const client = new Client({
    // Discord only sends what a bot asks for, so this one asks for everything.
    intents: Object.values(GatewayIntentBits) as GatewayIntentBits[],
    partials: Object.values(Partials) as Partials[],
    rest: {
      globalRequestsPerSecond: Infinity,
      async makeRequest(url, init) {
        const request = readRequest(url, init as RequestInit);
        const response = gateway.request(request) ?? (await discord.request(request));
        if (response) return response;
        const { method, path } = request;
        throw new Error(`The bot sent ${method} ${path}. ${unanswered}`);
      },
    },
    ws: { buildStrategy: gateway.buildStrategy },
  });
  let started: Promise<() => Promise<void>> | undefined;

  async function start() {
    const detach = await app.attach(client);
    await client.login("token");
    return detach;
  }

  /** Sends an event, and waits for its listeners. Returns how many there were. */
  async function send(event: string, type: GatewayDispatchEvents, payload: string) {
    await (started ??= start());
    // A payload only has the IDs of a member's roles.
    for (const role of server.roles.values())
      gateway.dispatch(GatewayDispatchEvents.GuildRoleCreate, { guild_id: server.id, role });
    for (const channel of server.channels.values()) {
      if (client.channels.cache.has(channel.id)) continue;
      const { ThreadCreate, ChannelCreate } = GatewayDispatchEvents;
      gateway.dispatch(isThread(channel) ? ThreadCreate : ChannelCreate, channel);
    }
    const running = collect(client, event, () => gateway.dispatch(type, JSON.parse(payload)));
    await Promise.all(running);
    return running.length;
  }

  const bot = createTestBot(server, discord, {
    app,
    async deliver(interaction) {
      await send(Events.InteractionCreate, GatewayDispatchEvents.InteractionCreate, interaction);
    },
    async runTasks() {
      await (started ??= start());
      await app["tasks"].runAll();
    },
    async stop() {
      const detach = await started;
      await detach?.();
      await client.destroy();
    },
  });

  const event: GatewayTestBot["event"] = async (type, data) => {
    await (started ??= start());
    if (!client.listenerCount(type)) throw new Error(`Unknown event: ${type}`);
    const payload = JSON.stringify(completeEvent(server, type, data));
    if (!(await send(type, dispatches[type], payload)))
      throw new Error(
        `Discord.js ignored ${type}. Its data is incomplete, or about something the bot doesn't know`,
      );
  };
  return Object.assign(bot, { client, event });
}

const dispatches = Object.fromEntries(
  Object.entries(Events).map(([key, type]) => [type, GatewayDispatchEvents[key as EventKey]]),
) as Record<keyof EventData, GatewayDispatchEvents>;

/** Fills in what Discord always sends with an event. */
function completeEvent(
  server: TestServer,
  type: keyof EventData,
  data: TestMessage & { user?: TestUser; guild_id?: string },
) {
  const { author, user } = data;
  const event = { guild_id: server.id, ...data };
  if (event.guild_id && event.channel_id) server.find(event.channel_id);
  if (type === Events.MessageCreate || type === Events.MessageUpdate) {
    const member = event.guild_id && server.member(author);
    return { member, ...event, ...server.message(data) };
  }
  if (type.startsWith("guildMember"))
    return { ...server.member(user), ...event, user: server.user(user) };
  return user ? { ...event, user: server.user(user) } : event;
}

/**
 * Discord.js doesn't wait for listeners, but a test has to.
 *
 * @returns What the event's listeners returned.
 */
function collect(client: Client, event: string, dispatch: () => void) {
  const { emit } = client;
  const running: unknown[] = [];
  client.emit = (type: any, ...args: any[]) => {
    if (type !== event) return emit.call(client, type, ...args);
    const listeners = client.rawListeners(type);
    running.push(...listeners.map((listener) => listener.apply(client, args)));
    return listeners.length > 0;
  };
  try {
    dispatch();
  } finally {
    client.emit = emit;
  }
  return running;
}

type Strategy = NonNullable<NonNullable<ClientOptions["ws"]>["buildStrategy"]>;

/** Creates a connection that says what a test wants, instead of what Discord does. */
function createGateway(server: TestServer) {
  let emit: (event: "ready" | "dispatch", data: object) => void;

  function dispatch(t: GatewayDispatchEvents, d: object) {
    emit("dispatch", { op: GatewayOpcodes.Dispatch, s: 1, t, d });
  }

  const buildStrategy: Strategy = (manager) => {
    // Discord.js doesn't export the enum with the names of these events.
    const events = manager as { emit(event: string, payload: object): unknown };
    emit = (event, data) => void events.emit(event, { data, shardId: 0 });
    return {
      connect() {
        const { bot, id } = server;
        const ready = {
          application: { id: bot.id, flags: 0 },
          guilds: [{ id, unavailable: true }],
          resume_gateway_url: "",
          session_id: "",
          user: bot,
          v: 10,
        };
        emit("ready", ready);
        dispatch(GatewayDispatchEvents.Ready, ready);
        dispatch(GatewayDispatchEvents.GuildCreate, server.toJSON());
      },
      destroy() {},
      fetchStatus: () => {
        throw new Error("A test bot has no shards");
      },
      send() {},
      spawn() {},
    };
  };

  return {
    buildStrategy,
    dispatch,
    /** Tells Discord.js where to connect. */
    request({ path }: DiscordRequest) {
      if (path !== "/gateway/bot") return undefined;
      const limit = { total: 1, remaining: 1, reset_after: 0, max_concurrency: 1 };
      return Response.json({ url: "", shards: 1, session_start_limit: limit });
    },
  };
}
