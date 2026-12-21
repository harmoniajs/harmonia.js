import {
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
  InteractionResponseType,
  InteractionType,
  MessageFlags,
  type APIApplicationCommandInteraction,
  type APIApplicationCommandOption,
  type APIChatInputApplicationCommandInteractionData,
  type APIInteraction,
  type APIAllowedMentions,
  type APIInteractionResponseCallbackData,
  type APIMessage,
  type APIMessageTopLevelComponent,
  type APIUser,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import { CommandRegistry, type CommandAvailability } from "./internal/command-registry.js";
import { verifyRequest } from "./internal/discord-signature.js";
import { hasProperty, isObject, isPrimitive, toError } from "./internal/values.js";

export { ui } from "./ui.js";
export type {
  Color,
  ContainerChild,
  ContainerOptions,
  DividerOptions,
  EmbedOptions,
  FileOptions,
  GalleryItem,
  LinkOptions,
  MediaOptions,
  MessageChild,
  SectionContent,
  SectionText,
} from "./ui.js";

/**
 * Augment to type the `env` that commands receive.
 *
 * @example
 * ```ts
 * declare module "harmonia.js/http" {
 *   interface Register {
 *     env: Env;
 *   }
 * }
 * ```
 */
export interface Register {}

declare global {
  namespace Cloudflare {
    interface Env {}
  }
}

/** The `env` that commands receive: `Register["env"]` if set, otherwise `Cloudflare.Env`. */
export type HttpEnv = Register extends { env: infer Env } ? Env : Cloudflare.Env;

/** A Components V2 message, such as one built with `ui.message()`. */
export interface HttpComponentsReply {
  components: APIMessageTopLevelComponent[];
  flags: MessageFlags.IsComponentsV2;
  allowed_mentions?: APIAllowedMentions;
}

/** A command reply: text, a message payload, or a Components V2 message. */
export type HttpReply =
  | string
  | Pick<APIInteractionResponseCallbackData, "content" | "embeds" | "allowed_mentions">
  | HttpComponentsReply;

const privateReply = Symbol("harmonia.http.ephemeral");

/** A reply only the user who ran the command can see. Create one with {@link ephemeral}. */
export interface EphemeralReply {
  readonly [privateReply]: true;
  readonly reply: HttpReply;
}

/**
 * Marks a reply as visible only to the user who ran the command.
 *
 * @param reply - The reply to send.
 * @returns The reply, marked as ephemeral.
 */
export function ephemeral(reply: HttpReply): EphemeralReply {
  return { [privateReply]: true, reply };
}

function isEphemeral(value: HttpReply | EphemeralReply): value is EphemeralReply {
  return hasProperty(value, privateReply, (marker): marker is true => marker === true);
}

/** What a command's guards, `run` and `onError` receive. */
export interface CommandContext {
  /** The `env` passed to the handler's `fetch`. */
  env: HttpEnv;
  /** The interaction payload from Discord. */
  interaction: APIApplicationCommandInteraction;
}

/** The context of a message command. */
export interface MessageContext extends CommandContext {
  /** The message the command was used on. */
  target: APIMessage;
}

/** The context of a user command. */
export interface UserContext extends CommandContext {
  /** The user the command was used on. */
  target: APIUser;
}

/** The context of a slash command. */
export interface SlashContext extends CommandContext {
  /** The options as Discord sent them. */
  options: NonNullable<APIChatInputApplicationCommandInteractionData["options"]>;
}

const guardResult = Symbol("harmonia.http.guard-result");

/** A guard result that lets the command run. Create one with {@link allow}. */
export interface GuardAllow<Extension extends object> {
  readonly [guardResult]: "allow";
  readonly extension: Extension;
}

/** A guard result that stops the command. Create one with {@link deny}. */
export interface GuardDeny {
  readonly [guardResult]: "deny";
  readonly reply: HttpReply | EphemeralReply;
}

/** What a guard returns. */
export type GuardResult<Extension extends object> = GuardAllow<Extension> | GuardDeny;

/**
 * A check that runs before the interaction is acknowledged.
 *
 * @typeParam Context - The context the check reads.
 * @typeParam Extension - The fields the check adds to `run`'s context.
 */
export type GuardCheck<Context, Extension extends object = object> = (
  context: Context,
) => GuardResult<Extension> | Promise<GuardResult<Extension>>;

/**
 * A guard from {@link guard}, which can chain further checks.
 *
 * @typeParam Context - The context the guard reads.
 * @typeParam Extension - The fields the guard adds to `run`'s context.
 */
export interface HttpGuard<Context, Extension extends object = object> extends GuardCheck<
  Context,
  Extension
> {
  /**
   * Chains a check that runs after this guard allows the command.
   *
   * @param next - The check. Its context includes this guard's fields.
   * @returns A guard that runs both checks and adds the fields of both.
   *
   * @example
   * ```ts
   * const smallAudio = audio.and(({ audio }) =>
   *   audio.size < 25_000_000 ? allow() : deny(ephemeral("That file is too large.")),
   * );
   * ```
   */
  and<Next extends object>(
    next: GuardCheck<Context & Extension, Next>,
  ): HttpGuard<Context, Extension & Next>;
}

/** Lets the command run. */
export function allow(): GuardAllow<Record<never, never>>;
/**
 * Lets the command run and adds fields to `run`'s context.
 *
 * @param extension - The fields to add.
 */
export function allow<Extension extends object>(extension: Extension): GuardAllow<Extension>;
export function allow(extension: Record<never, never> = {}): GuardAllow<Record<never, never>> {
  return { [guardResult]: "allow", extension };
}

/**
 * Stops the command and sends a reply instead.
 *
 * @param reply - The reply to send. Wrap it in {@link ephemeral} to send it privately.
 */
export function deny(reply: HttpReply | EphemeralReply): GuardDeny {
  return { [guardResult]: "deny", reply };
}

/** The type of {@link guard}. */
export interface GuardFactory {
  /**
   * Defines a guard for any command.
   *
   * @param check - The check. Its context has `env` and `interaction`.
   */
  <Extension extends object>(
    check: GuardCheck<CommandContext, Extension>,
  ): HttpGuard<CommandContext, Extension>;
  /**
   * Defines a guard for message commands.
   *
   * @param check - The check. Its context's `target` is the message.
   *
   * @example
   * ```ts
   * const audio = guard.message(({ target }) => {
   *   const file = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
   *   return file ? allow({ audio: file }) : deny(ephemeral("Pick a voice message."));
   * });
   * ```
   */
  message<Extension extends object>(
    check: GuardCheck<MessageContext, Extension>,
  ): HttpGuard<MessageContext, Extension>;
  /**
   * Defines a guard for user commands.
   *
   * @param check - The check. Its context's `target` is the user.
   */
  user<Extension extends object>(
    check: GuardCheck<UserContext, Extension>,
  ): HttpGuard<UserContext, Extension>;
  /**
   * Defines a guard for slash commands.
   *
   * @param check - The check. Its context's `options` are Discord's option payloads.
   */
  slash<Extension extends object>(
    check: GuardCheck<SlashContext, Extension>,
  ): HttpGuard<SlashContext, Extension>;
}

function chainable<Context, Extension extends object>(
  check: GuardCheck<Context, Extension>,
): HttpGuard<Context, Extension> {
  return Object.assign((context: Context) => check(context), {
    and<Next extends object>(next: GuardCheck<Context & Extension, Next>) {
      return chainable(async (context: Context): Promise<GuardResult<Extension & Next>> => {
        const first = await check(context);
        if (first[guardResult] === "deny") return first;
        const second = await next({ ...context, ...first.extension });
        if (second[guardResult] === "deny") return second;
        return allow({ ...first.extension, ...second.extension });
      });
    },
  });
}

/** Defines guards that several commands can share. */
export const guard: GuardFactory = Object.assign(
  <Context, Extension extends object>(check: GuardCheck<Context, Extension>) => chainable(check),
  { message: chainable, user: chainable, slash: chainable },
);

type GuardExtension<Guard> = Guard extends (context: never) => infer Result
  ? Extract<Awaited<Result>, GuardAllow<object>> extends GuardAllow<infer Extension>
    ? Extension
    : never
  : never;

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;

/** The fields that `Guards` add to `run`'s context. */
export type GuardExtensions<Guards> = Guards extends readonly unknown[]
  ? UnionToIntersection<GuardExtension<Guards[number]>>
  : object;

/** Where an app can be installed: Discord's installation contexts. */
export type InstallationContext = "guild" | "user";

/** Where a command can be used: Discord's interaction contexts. */
export type InteractionContext = "guild" | "botDM" | "privateChannel";

/** Where a command is available. */
export interface Availability {
  /**
   * Where the app must be installed for the command to appear.
   *
   * @defaultValue The installation contexts set for the app in the developer portal.
   */
  readonly install?: InstallationContext | readonly InstallationContext[];
  /**
   * Where the command can be used.
   *
   * @defaultValue Every context when `install` includes `"user"`, otherwise Discord's default.
   */
  readonly contexts?: readonly InteractionContext[];
}

interface CommandConfig<Context, Guards> extends Availability {
  /** The name shown in Discord. */
  readonly name: string;
  /** Acknowledges the interaction before `run`, then edits in its reply. */
  readonly defer?: boolean;
  /** Shows replies only to the user who ran the command. */
  readonly ephemeral?: boolean;
  /** Checks that run in order before `run`. The first denial stops the command. */
  readonly guards?: Guards;
  /** Handles the command and returns its reply. */
  run(context: Context & GuardExtensions<Guards>): HttpReply | Promise<HttpReply>;
  /**
   * Returns the reply to send when a guard or `run` throws.
   *
   * @param context - The command's context. `error` is the thrown value, or an `Error` with it
   * as `cause` if it isn't one.
   */
  onError?(context: Context & { error: Error }): HttpReply | Promise<HttpReply>;
}

interface SlashCommandConfig<Guards> extends CommandConfig<SlashContext, Guards> {
  /** The description shown in Discord, 1 to 100 characters. */
  readonly description: string;
  /** Discord's option definitions. */
  readonly options?: readonly APIApplicationCommandOption[];
}

type Route<Context> = CommandConfig<Context, readonly GuardCheck<Context>[]>;

/** A message command. Create one with {@link messageCommand}. */
export interface MessageCommand extends Route<MessageContext> {
  readonly commandKind: "message";
}

/** A user command. Create one with {@link userCommand}. */
export interface UserCommand extends Route<UserContext> {
  readonly commandKind: "user";
}

/** A slash command. Create one with {@link command}. */
export interface SlashCommand extends SlashCommandConfig<readonly GuardCheck<SlashContext>[]> {
  readonly commandKind: "slash";
}

/** A command for {@link createHandler}. */
export type HttpCommand = MessageCommand | UserCommand | SlashCommand;

/**
 * Defines a command in a message's **Apps** menu.
 *
 * @param config - The command. Its context's `target` is the message.
 * @returns The command, for {@link createHandler}.
 */
export function messageCommand<const Guards extends readonly GuardCheck<MessageContext>[]>(
  config: CommandConfig<MessageContext, Guards>,
): MessageCommand {
  return { ...config, commandKind: "message" };
}

/**
 * Defines a command in a user's **Apps** menu.
 *
 * @param config - The command. Its context's `target` is the user.
 * @returns The command, for {@link createHandler}.
 */
export function userCommand<const Guards extends readonly GuardCheck<UserContext>[]>(
  config: CommandConfig<UserContext, Guards>,
): UserCommand {
  return { ...config, commandKind: "user" };
}

/**
 * Defines a slash command.
 *
 * @param config - The command. Its context's `options` are Discord's option payloads.
 * @returns The command, for {@link createHandler}.
 */
export function command<const Guards extends readonly GuardCheck<SlashContext>[]>(
  config: SlashCommandConfig<Guards>,
): SlashCommand {
  return { ...config, commandKind: "slash" };
}

type Send = (url: string, init: RequestInit) => Promise<Response>;

/** Options for {@link createHandler}. `install` and `contexts` apply to commands that don't set them. */
export interface HttpConfig extends Availability {
  /** Discord's hex public key, or a function that reads it from `env`. */
  publicKey: string | ((env: HttpEnv) => string);
  /** The commands to handle and register. */
  commands: readonly HttpCommand[];
  /**
   * Receives every error from guards, `run`, `onError` and reply delivery. `error` is the thrown
   * value, or an `Error` with it as `cause` if it isn't one.
   */
  onError?: (event: { error: Error; interactionId: string; command: string }) => void;
  /** Replaces the global `fetch` used to edit replies and send follow-ups. */
  fetch?: Send;
}

interface ExecutionContext {
  waitUntil(task: Promise<void>): void;
}

const installationTypes = {
  guild: ApplicationIntegrationType.GuildInstall,
  user: ApplicationIntegrationType.UserInstall,
} satisfies Record<InstallationContext, ApplicationIntegrationType>;

const interactionContexts = {
  guild: InteractionContextType.Guild,
  botDM: InteractionContextType.BotDM,
  privateChannel: InteractionContextType.PrivateChannel,
} satisfies Record<InteractionContext, InteractionContextType>;

const everyContext: readonly InteractionContext[] = ["guild", "botDM", "privateChannel"];

function availability(command: Availability, defaults: Availability): CommandAvailability {
  const install = command.install ?? defaults.install;
  const installs = install === undefined ? undefined : [install].flat();
  const contexts =
    command.contexts ??
    defaults.contexts ??
    (installs?.includes("user") ? everyContext : undefined);
  return {
    integrationTypes: installs?.map((name) => installationTypes[name]),
    contexts: contexts?.map((name) => interactionContexts[name]),
  };
}

function serialize(command: HttpCommand): RESTPostAPIApplicationCommandsJSONBody {
  const { name } = command;
  if (command.commandKind === "message") return { name, type: ApplicationCommandType.Message };
  if (command.commandKind === "user") return { name, type: ApplicationCommandType.User };
  return {
    name,
    type: ApplicationCommandType.ChatInput,
    description: command.description,
    options: [...(command.options ?? [])],
  };
}

function message(value: HttpReply | EphemeralReply): APIInteractionResponseCallbackData {
  const reply = isEphemeral(value) ? value.reply : value;
  if (!isObject(reply)) return { content: reply, allowed_mentions: { parse: [] } };
  const allowed_mentions = reply.allowed_mentions ?? { parse: [] };
  if ("components" in reply) {
    return { components: reply.components, flags: MessageFlags.IsComponentsV2, allowed_mentions };
  }
  return { content: reply.content, embeds: reply.embeds, allowed_mentions };
}

function immediate(reply: HttpReply | EphemeralReply, ephemeral = false) {
  const data = message(reply);
  if (data.content && data.content.length > 2000)
    throw new RangeError("Immediate replies cannot exceed 2,000 characters; use defer: true");
  const flags = (data.flags ?? 0) | (ephemeral || isEphemeral(reply) ? MessageFlags.Ephemeral : 0);
  return Response.json({
    type: InteractionResponseType.ChannelMessageWithSource,
    data: { ...data, flags: flags || undefined },
  });
}

async function completeDeferred(
  send: Send,
  interaction: APIApplicationCommandInteraction,
  reply: HttpReply | EphemeralReply,
  ephemeral: boolean,
) {
  const url = `https://discord.com/api/v10/webhooks/${interaction.application_id}/${encodeURIComponent(interaction.token)}`;
  const headers = { "Content-Type": "application/json" };
  const data = message(reply);
  let remaining = data.content ?? "";
  function nextChunk() {
    // Keep surrogate pairs together at Discord's 2,000-character boundary.
    const end =
      remaining.length > 2000 && /[\uD800-\uDBFF]/.test(remaining.charAt(1999)) ? 1999 : 2000;
    const chunk = remaining.slice(0, end);
    remaining = remaining.slice(end);
    return chunk;
  }
  if (remaining) data.content = nextChunk();
  const edit = () =>
    send(`${url}/messages/@original`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(data),
    });
  let response = await edit();
  // A fast handler can finish before Discord has recorded the deferred response.
  for (const delay of [200, 400, 800]) {
    if (response.status !== 404) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    response = await edit();
  }
  if (!response.ok) throw new Error(`Discord reply edit failed (${response.status})`);
  while (remaining) {
    const followup = await send(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        content: nextChunk(),
        allowed_mentions: data.allowed_mentions,
        flags: ephemeral ? MessageFlags.Ephemeral : undefined,
      }),
    });
    if (!followup.ok) throw new Error(`Discord follow-up failed (${followup.status})`);
  }
}

async function runGuards<Context>(
  guards: readonly GuardCheck<Context>[] | undefined,
  context: Context,
): Promise<GuardResult<Record<never, never>>> {
  let allowed = allow();
  for (const check of guards ?? []) {
    const result = await check({ ...context, ...allowed.extension });
    if (result[guardResult] === "deny") return result;
    allowed = allow({ ...allowed.extension, ...result.extension });
  }
  return allowed;
}

const failure = ephemeral("The command could not be completed.");

interface RegisteredCommand extends CommandAvailability {
  readonly commandKind: HttpCommand["commandKind"];
  readonly name: string;
  readonly command: HttpCommand;
}

/**
 * Creates a Fetch handler for Discord application commands.
 *
 * @param config - The commands and handler options.
 * @returns `fetch(request, env, ctx)` to answer interactions, and `commandData()` for `deployCommands`.
 */
export function createHandler(config: HttpConfig) {
  const registry = new CommandRegistry<{ definition: RegisteredCommand }>();
  for (const command of config.commands) {
    const { commandKind, name } = command;
    registry.add({ definition: { commandKind, name, command, ...availability(command, config) } });
  }

  async function respond<Context extends CommandContext>(
    command: Route<Context>,
    context: Context,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const { interaction } = context;
    const report = (cause: unknown) => {
      const event = { command: command.name, interactionId: interaction.id };
      if (config.onError) config.onError({ ...event, error: toError(cause) });
      else console.error("Discord command failed", event);
    };
    const recover = async (cause: unknown): Promise<HttpReply | EphemeralReply> => {
      const error = toError(cause);
      report(error);
      if (!command.onError) return failure;
      try {
        return await command.onError({ ...context, error });
      } catch (handlerError) {
        report(handlerError);
        return failure;
      }
    };
    const answer = (reply: HttpReply | EphemeralReply) => {
      try {
        return immediate(reply, command.ephemeral);
      } catch (cause) {
        report(cause);
        return immediate(failure);
      }
    };

    const guarded = await runGuards(command.guards, context).catch(async (cause) =>
      deny(await recover(cause)),
    );
    if (guarded[guardResult] === "deny") return answer(guarded.reply);

    const result = Promise.resolve()
      .then(() => command.run({ ...context, ...guarded.extension }))
      .catch(recover);
    if (!command.defer) return answer(await result);

    ctx.waitUntil(
      result
        .then((reply) =>
          completeDeferred(config.fetch ?? fetch, interaction, reply, command.ephemeral ?? false),
        )
        .catch(report),
    );
    return Response.json({
      type: InteractionResponseType.DeferredChannelMessageWithSource,
      data: { flags: command.ephemeral ? MessageFlags.Ephemeral : undefined },
    });
  }

  async function handle(request: Request, env: HttpEnv, ctx: ExecutionContext): Promise<Response> {
    if (request.method !== "POST")
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const key = isPrimitive(config.publicKey, "string") ? config.publicKey : config.publicKey(env);
    const body = await verifyRequest(request, key);
    if (!body) return new Response(null, { status: 401 });

    let interaction: APIInteraction;
    try {
      interaction = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (interaction?.type === InteractionType.Ping)
      return Response.json({ type: InteractionResponseType.Pong });
    if (
      interaction?.type !== InteractionType.ApplicationCommand ||
      !interaction.data ||
      !interaction.application_id ||
      !interaction.token ||
      !interaction.id
    )
      return new Response(null, { status: 400 });

    const { data } = interaction;
    switch (data.type) {
      case ApplicationCommandType.Message: {
        const command = registry.get("message", data.name)?.definition.command;
        const target = data.resolved?.messages?.[data.target_id];
        if (command?.commandKind === "message" && target)
          return respond(command, { env, interaction, target }, ctx);
        break;
      }
      case ApplicationCommandType.User: {
        const command = registry.get("user", data.name)?.definition.command;
        const target = data.resolved?.users?.[data.target_id];
        if (command?.commandKind === "user" && target)
          return respond(command, { env, interaction, target }, ctx);
        break;
      }
      case ApplicationCommandType.ChatInput: {
        const command = registry.get("slash", data.name)?.definition.command;
        if (command?.commandKind === "slash")
          return respond(command, { env, interaction, options: data.options ?? [] }, ctx);
      }
    }
    return immediate(ephemeral("This command or its target is unavailable."));
  }

  return {
    fetch: handle,
    commandData: () => registry.serialize(({ command }) => serialize(command)),
  };
}
