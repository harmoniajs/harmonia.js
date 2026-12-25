import {
  Client,
  Events,
  GatewayDispatchEvents,
  GatewayIntentBits,
  GatewayOpcodes,
  type ClientOptions,
} from "discord.js";
import { Harmonia, type HarmoniaConfig } from "./index.js";
import { createTestDiscord, readRequest, type DiscordRequest } from "./internal/test-discord.js";
import { createTestServer, isThread, type TestServer } from "./internal/test-server.js";
import { onlyFor } from "./internal/translations.js";
import type { StateStore } from "./store.js";
import { createMemoryStore } from "./stores/memory.js";
import { createTestBot, type TestBot, type TestBotOptions, type TestReply } from "./test-bot.js";

export type {
  TestAttachment,
  TestBot,
  TestChannel,
  TestClick,
  TestFields,
  TestMessage,
  TestReply,
  TestRole,
  TestSender,
  TestUser,
  TestValue,
  TestValues,
} from "./test-bot.js";

/** A request that the bot sent to Discord. */
export type TestRequest = Pick<DiscordRequest, "method" | "path" | "body">;

/** Options for {@link testBot}. */
export interface TestBotConfig extends Omit<HarmoniaConfig, "state">, TestBotOptions {
  /**
   * Where components, views, cooldowns and tasks are saved.
   *
   * @defaultValue In memory.
   */
  readonly state?: StateStore;
  /**
   * Answers the bot's requests that aren't replies, such as a ban. Return what Discord would, if the
   * bot uses it. Without this, those requests fail, except for sending messages and starting threads.
   *
   * @example
   * ```ts
   * const bans: string[] = [];
   * const bot = testBot({
   *   modules: [moderation],
   *   onRequest({ method, path }) {
   *     if (method === "PUT") bans.push(path);
   *   },
   * });
   * ```
   */
  readonly onRequest?: (request: TestRequest) => unknown;
}

/** A {@link TestBot} that runs on Discord.js. */
export interface GatewayTestBot extends TestBot<Harmonia> {
  /**
   * The messages that the bot sent to a channel, a thread or a user, instead of as a reply. The
   * oldest comes first.
   *
   * @example
   * ```ts
   * await bot.command("announce", { text: "We're live!" });
   * const news = bot.messages[0]!;
   * expect(news.content).toBe("We're live!");
   * await news.click("Got it", { as: { username: "sam" } });
   * ```
   */
  readonly messages: readonly TestReply[];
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
  const discord = createTestDiscord(server);
  const gateway = createGateway(server);
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    rest: {
      globalRequestsPerSecond: Infinity,
      async makeRequest(url, init) {
        const request = readRequest(url, init as RequestInit);
        return (
          gateway.request(request) ?? (await discord.request(request)) ?? (await other(request))
        );
      },
    },
    ws: { buildStrategy: gateway.buildStrategy },
  });
  const listeners = trackListeners(client);
  let started: Promise<() => Promise<void>> | undefined;

  async function other(request: DiscordRequest) {
    const { method, path, body } = request;
    const data = (await onRequest?.({ method, path, body })) ?? discord.create(request);
    if (data === undefined && !onRequest)
      throw new Error(`The bot sent ${method} ${path}. Answer it with \`onRequest\` in testBot()`);
    return data === undefined ? new Response(null, { status: 204 }) : Response.json(data);
  }

  async function start() {
    const detach = await app.attach(client);
    await client.login("token");
    return detach;
  }

  const bot = createTestBot(server, discord, {
    app,
    async deliver(interaction) {
      await (started ??= start());
      // An interaction only has the IDs of a member's roles.
      for (const role of server.roles.values())
        gateway.dispatch(GatewayDispatchEvents.GuildRoleCreate, { guild_id: server.id, role });
      for (const channel of server.channels.values()) {
        if (client.channels.cache.has(channel.id)) continue;
        const { ThreadCreate, ChannelCreate } = GatewayDispatchEvents;
        gateway.dispatch(isThread(channel) ? ThreadCreate : ChannelCreate, channel);
      }
      gateway.dispatch(GatewayDispatchEvents.InteractionCreate, JSON.parse(interaction));
      await listeners();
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

  return Object.assign(bot, { client });
}

/**
 * Discord.js doesn't wait for listeners, but a test has to.
 *
 * @returns A function that waits for the listeners of the last interaction.
 */
function trackListeners(client: Client) {
  const emit = client.emit.bind(client);
  let running: unknown[] = [];
  client.emit = (event: any, ...args: any[]) => {
    if (event !== Events.InteractionCreate) return emit(event, ...args);
    const listeners = client.rawListeners(event);
    running = listeners.map((listener) => listener.apply(client, args));
    return listeners.length > 0;
  };
  return () => Promise.all(running);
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
