import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  InteractionType,
  type APIApplicationCommandOption,
  type APIApplicationCommandOptionChoice,
  type APIAttachment,
  type APIEmbed,
  type APIInteractionDataResolvedChannel,
  type APIMessage,
  type APIMessageTopLevelComponent,
  type APIModalInteractionResponseCallbackData,
  type APIRole,
  type APIUser,
  type LocaleString,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { PermissionName } from "./command-settings.js";
import {
  isPrivate,
  type Exchange,
  type PostedMessage,
  type TestDiscord,
} from "./internal/test-discord.js";
import {
  createInput,
  findNamed,
  type ComponentSettings,
  type OptionSettings,
} from "./internal/test-input.js";
import { findComponent, textOf } from "./internal/test-message.js";
import { snowflake, type TestServer } from "./internal/test-server.js";

/**
 * A user, with whatever the test needs to know about them. The same `username` is always the same
 * user, and has the same ID.
 */
export interface TestUser extends Partial<Omit<APIUser, "locale">> {
  /**
   * The language they use Discord in.
   *
   * @defaultValue The `locale` of `testBot()`.
   */
  readonly locale?: LocaleString;
  /**
   * What they're allowed to do in the server.
   *
   * @defaultValue Nothing.
   */
  readonly permissions?: readonly PermissionName[];
  /** Their roles in the server. */
  readonly roles?: readonly TestRole[];
  /**
   * Whether they accept direct messages from the bot.
   *
   * @defaultValue true
   */
  readonly dms?: boolean;
}

/** A request that the bot sent to Discord. */
export interface TestRequest {
  /** The method, such as `PUT`. */
  readonly method: string;
  /** The path without `/api/v10`, such as `/guilds/1/bans/2`, and the query if there is one. */
  readonly path: string;
  /** What the bot sent, if it did. */
  readonly body: any;
}

/** Options that {@link TestBot} has with either runtime. */
export interface TestBotOptions {
  /**
   * Answers the bot's requests that aren't replies, such as a ban. Return what Discord would, if the
   * bot uses it. Without this, those requests fail, except for messages and threads.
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
  /**
   * The language of the server, and of everyone without a `locale` of their own.
   *
   * @defaultValue "en-US"
   */
  readonly locale?: LocaleString;
}

/** A role. The same `name` is always the same role. */
export interface TestRole extends Partial<APIRole> {}

/** A channel. The same `name` is always the same channel. */
export type TestChannel = Partial<
  Pick<APIInteractionDataResolvedChannel, "id" | "name" | "type" | "permissions">
>;

/** An uploaded file. */
export interface TestAttachment extends Partial<APIAttachment> {}

/** A message that someone uses a command on. */
export interface TestMessage extends Omit<Partial<APIMessage>, "author"> {
  readonly author?: TestUser;
}

/** What Discord sends with an event. It only needs what the handler reads. */
export type TestEventData<Data> = {
  [Key in keyof Data]?: Key extends "user" | "author" ? TestUser : Partial<Data[Key]>;
};

/** What someone enters: text, a number, `true` or `false`, or what they pick from a list. */
export type TestValue =
  | string
  | number
  | boolean
  | TestUser
  | TestRole
  | TestChannel
  | TestAttachment;

/** A command's options, by the name that Discord shows. */
export type TestValues = Readonly<Record<string, TestValue | undefined>>;

/** A modal's fields, by their key in `fields`. */
export type TestFields = Readonly<Record<string, TestValue | readonly TestValue[] | undefined>>;

/** Who uses a command, and where. */
export interface TestSender {
  /**
   * Who uses it.
   *
   * @defaultValue A user called `user`, without permissions.
   */
  readonly as?: TestUser;
  /**
   * Uses it in a direct message instead of a server.
   *
   * @defaultValue false
   */
  readonly dm?: boolean;
  /**
   * The channel to use it in. To use it in a thread, set the `type`.
   *
   * @defaultValue A text channel called `general`.
   */
  readonly channel?: TestChannel;
}

/** Who uses a component, and which one. */
export interface TestClick {
  /**
   * Who uses it.
   *
   * @defaultValue Whoever the reply or direct message is for. For a message in a channel, a user
   * called `user`.
   */
  readonly as?: TestUser;
  /** Which one, if several look the same. The first is `0`. */
  readonly index?: number;
}

/** What the bot replied. If the bot edits its message, this changes too. */
export interface TestReply {
  /** The message's text. For Components V2, the text of every text display, one per line. */
  readonly content: string;
  /** The message's embeds. */
  readonly embeds: readonly APIEmbed[];
  /** The message's components, in Discord's format. */
  readonly components: readonly APIMessageTopLevelComponent[];
  /** The files that the bot attached. */
  readonly files: readonly File[];
  /** Whether only one user can see it. */
  readonly ephemeral: boolean;
  /** The other messages that the bot sent for the same interaction. */
  readonly followUps: readonly TestReply[];
  /** The modal that the bot opened, in Discord's format. */
  readonly modal?: APIModalInteractionResponseCallbackData;
  /**
   * Clicks a button.
   *
   * @param label - The text on the button, or its emoji if it has no text.
   * @param options - Who clicks it, and which one if several look the same.
   * @returns The bot's new message, or this one if the bot didn't send any.
   *
   * @example
   * ```ts
   * const reply = await bot.command("refund", { order: "1234" });
   * await reply.click("Approve");
   * expect(reply.content).toBe("Refunded order 1234.");
   * ```
   */
  click(label: string, options?: TestClick): Promise<TestReply>;
  /**
   * Picks values in a select menu.
   *
   * @param placeholder - The menu's text, which is `Make a selection` by default.
   * @param values - One or more of the menu's values, or users, roles or channels.
   * @param options - Who picks them, and in which menu if several look the same.
   * @returns The bot's new message, or this one if the bot didn't send any.
   */
  select(
    placeholder: string,
    values: TestValue | readonly TestValue[],
    options?: TestClick,
  ): Promise<TestReply>;
  /**
   * Submits the modal that the bot opened.
   *
   * @param fields - What to enter. Fields that you leave out keep what they start with.
   * @returns The bot's new message, or the one under the modal if the bot didn't send any.
   *
   * @example
   * ```ts
   * const form = await bot.command("report");
   * const reply = await form.submit({ player: { username: "sam" }, reason: "Spam" });
   * ```
   */
  submit(fields?: TestFields): Promise<TestReply>;
}

/**
 * A bot in a simulated Discord.
 *
 * @typeParam App - What runs the bot's commands.
 */
export interface TestBot<App> {
  /** What runs the bot's commands, such as to reach its `views`. */
  readonly app: App;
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
  /**
   * Uses a slash command, and waits until its handler is done.
   *
   * @param name - The command's name, including subcommands, such as `config roles add`.
   * @param options - What to enter, by the name that Discord shows.
   * @param sender - Who uses it, and where.
   * @returns The bot's reply.
   * @throws Error if Discord wouldn't send this, such as without a required option.
   */
  command(name: string, options?: TestValues, sender?: TestSender): Promise<TestReply>;
  /**
   * Uses a command in a user's menu, and waits until its handler is done.
   *
   * @param name - The command's name.
   * @param target - Whose menu it is.
   * @param sender - Who uses it, and where.
   * @returns The bot's reply.
   */
  userCommand(name: string, target?: TestUser, sender?: TestSender): Promise<TestReply>;
  /**
   * Uses a command in a message's menu, and waits until its handler is done.
   *
   * @param name - The command's name.
   * @param target - Whose menu it is.
   * @param sender - Who uses it, and where.
   * @returns The bot's reply.
   */
  messageCommand(name: string, target?: TestMessage, sender?: TestSender): Promise<TestReply>;
  /**
   * Types in an option that has autocomplete.
   *
   * @param name - The command's name, including subcommands.
   * @param options - What's been entered so far. The last one is being typed.
   * @param sender - Who is typing, and where.
   * @returns The bot's suggestions.
   *
   * @example
   * ```ts
   * const books = await bot.autocomplete("search", { shelf: "fantasy", title: "har" });
   * ```
   */
  autocomplete(
    name: string,
    options: TestValues,
    sender?: TestSender,
  ): Promise<readonly APIApplicationCommandOptionChoice[]>;
  /**
   * Runs every task that's waiting, no matter when it's due, and waits until they're done.
   *
   * @example
   * ```ts
   * await bot.command("remind", { text: "Stretch!" });
   * await bot.runTasks();
   * expect(bot.messages[0]!.content).toBe("Stretch!");
   * ```
   */
  runTasks(): Promise<void>;
  /** Stops the bot, and cleans up its modules and views. */
  stop(): Promise<void>;
}

/** What differs between the Gateway and HTTP. */
interface Runtime<App> {
  readonly app: App;
  /** Sends an interaction to the app, and waits until it's done. */
  deliver(interaction: string, token: string): Promise<void>;
  runTasks(): Promise<void>;
  stop(): Promise<void>;
}

/** Creates a test bot for either runtime. */
export function createTestBot<
  App extends { commandData(): RESTPostAPIApplicationCommandsJSONBody[] },
>(
  server: TestServer,
  discord: TestDiscord,
  { app, deliver, runTasks, stop }: Runtime<App>,
): TestBot<App> {
  /** What a message says if there is none, because the bot opened a modal or deleted its reply. */
  const blank: PostedMessage = { data: server.message({}), files: new Map() };

  async function send(
    type: InteractionType,
    data: object,
    sender: TestSender,
    source?: PostedMessage,
  ) {
    const origin = server.origin(sender);
    const exchange = discord.open(origin.channel_id, source);
    const interaction = {
      ...origin,
      id: snowflake(),
      application_id: server.bot.id,
      app_permissions: server.botPermissions,
      attachment_size_limit: 10 * 1024 ** 2,
      entitlements: [],
      message: source?.data,
      token: exchange.token,
      type,
      version: 1,
      data,
    };
    await deliver(JSON.stringify(interaction), exchange.token);
    return exchange;
  }

  async function use(type: InteractionType, data: object, sender: TestSender, on?: PostedMessage) {
    const { sent, original, modal } = await send(type, data, sender, on);
    const [message = on, ...followUps] = sent;
    if (!message && !original && !modal) throw new Error("The bot didn't reply");
    return read(sender, message, followUps, modal);
  }

  function read(
    sender: TestSender,
    message?: PostedMessage,
    followUps: readonly PostedMessage[] = [],
    modal?: Exchange["modal"],
  ): TestReply {
    const { data, files } = message ?? blank;

    /** Uses a component of the message. */
    function press(component: ComponentSettings, values: object, as = sender.as) {
      const { type: component_type, custom_id } = component;
      const data = { component_type, custom_id, ...values };
      return use(InteractionType.MessageComponent, data, { ...sender, as }, message);
    }

    return {
      get content() {
        return textOf(data);
      },
      get embeds() {
        return data.embeds;
      },
      get components() {
        return data.components ?? [];
      },
      get files() {
        return data.attachments.flatMap(({ id }) => files.get(id) ?? []);
      },
      get ephemeral() {
        return isPrivate(data);
      },
      followUps: followUps.map((message) => read(sender, message)),
      modal,
      async click(label, { as, index } = {}) {
        return press(findComponent("button", data, label, index), {}, as);
      },
      async select(placeholder, values, { as, index } = {}) {
        const menu = findComponent("menu", data, placeholder, index);
        const { pick, resolved } = createInput(server, sender);
        return press(menu, { values: pick(placeholder, menu, [values].flat()), resolved }, as);
      },
      async submit(values = {}) {
        if (!modal) throw new Error(`The bot didn't open a modal. It replied "${this.content}"`);
        const { complete, resolved } = createInput(server, sender);
        const data = { custom_id: modal.custom_id, components: complete(modal, values), resolved };
        return use(InteractionType.ModalSubmit, data, sender, message);
      },
    };
  }

  /** Finds a command of one kind, or says what to call for another kind. */
  function find(type: ApplicationCommandType, name: string) {
    const routes = app.commandData().flatMap(routesOf);
    const named = routes.filter((route) => route.name === name);
    if (named[0] && !named.some((route) => route.type === type))
      throw new Error(`Use \`${methods[named[0].type]}()\` for "${name}"`);
    const usable = routes.filter((route) => route.type === type);
    return findNamed("command", name, usable);
  }

  /** Uses a command in the menu of a user or a message. */
  function useMenu(type: ApplicationCommandType, name: string, target: object, sender: TestSender) {
    find(type, name);
    const data = { id: snowflake(), type, name, ...target };
    return use(InteractionType.ApplicationCommand, data, sender);
  }

  return {
    app,
    runTasks,
    stop,
    get messages() {
      return discord.sent.map((message) => read(server.audience(message.data), message));
    },
    async command(name, values = {}, sender = {}) {
      const { options, wrap } = find(ApplicationCommandType.ChatInput, name);
      const { fill, resolved } = createInput(server, sender);
      const data = { ...wrap(fill(options, values)), resolved };
      return use(InteractionType.ApplicationCommand, data, sender);
    },
    async userCommand(name, target = {}, sender = {}) {
      const { resolve, resolved } = createInput(server, sender);
      const target_id = resolve({ kind: "user" }, target);
      return useMenu(ApplicationCommandType.User, name, { target_id, resolved }, sender);
    },
    async messageCommand(name, target = {}, sender = {}) {
      const { channel_id } = server.origin(sender);
      const message = server.message({ channel_id, ...target });
      const { id: target_id } = message;
      const resolved = { messages: { [target_id]: message } };
      return useMenu(ApplicationCommandType.Message, name, { target_id, resolved }, sender);
    },
    async autocomplete(name, values, sender = {}) {
      const { options, wrap } = find(ApplicationCommandType.ChatInput, name);
      const data = wrap(createInput(server, sender).type(options, values));
      const type = InteractionType.ApplicationCommandAutocomplete;
      const { choices = [] } = await send(type, data, sender);
      return choices;
    },
  };
}

/** What a test calls to use each kind of command. */
const methods: Partial<Record<ApplicationCommandType, keyof TestBot<unknown>>> = {
  [ApplicationCommandType.ChatInput]: "command",
  [ApplicationCommandType.User]: "userCommand",
  [ApplicationCommandType.Message]: "messageCommand",
};

/** A command or subcommand. */
interface CommandRoute {
  readonly type: ApplicationCommandType;
  /** The full name, such as `config roles add`. */
  readonly name: string;
  readonly options: readonly OptionSettings[];
  /** Puts the filled-in options where they go in an interaction. */
  wrap(options: readonly object[]): object;
}

/** Finds what someone can use: the command itself, or each of its subcommands. */
function routesOf(command: RESTPostAPIApplicationCommandsJSONBody): CommandRoute[] {
  const { type = ApplicationCommandType.ChatInput, name } = command;
  const { options = [] } = "options" in command ? command : {};
  return routes(name, options, (options) => ({ id: snowflake(), type, name, options }));

  function routes(
    path: string,
    options: readonly APIApplicationCommandOption[],
    wrap: CommandRoute["wrap"],
  ): CommandRoute[] {
    const nested = options.filter(isNested);
    if (!nested.length) return [{ type, name: path, options, wrap }];
    return nested.flatMap(({ type, name, options = [] }) =>
      routes(`${path} ${name}`, options, (options) => wrap([{ type, name, options }])),
    );
  }
}

function isNested(option: APIApplicationCommandOption) {
  return (
    option.type === ApplicationCommandOptionType.Subcommand ||
    option.type === ApplicationCommandOptionType.SubcommandGroup
  );
}
