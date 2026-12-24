import type {
  APIApplicationCommand,
  RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import { request, type Send } from "./internal/discord-request.js";

/** Where to publish commands: everywhere, or in one server. */
export type DeploymentScope = "global" | { guildId: string };

/** Options for {@link deployCommands}. */
export interface DeployCommandsOptions {
  /** A `Harmonia` app, or a handler from `createHandler()`. */
  app: { commandData(): RESTPostAPIApplicationCommandsJSONBody[] };
  /** The Discord application's ID. */
  applicationId: string;
  /** The bot token. */
  token: string;
  /** Where to publish the commands. Servers are best for testing. */
  scope: DeploymentScope;
  /**
   * Allows an app without commands, which deletes every command in the scope.
   *
   * @defaultValue false
   */
  allowEmpty?: boolean;
  /** Replaces the global `fetch` for the call to Discord. */
  fetch?: Send;
}

/**
 * Publishes an app's commands to Discord. This replaces every command in the scope, so commands
 * that aren't in the app are deleted.
 *
 * @param options - The app, its credentials and where to publish.
 * @returns The commands as Discord saved them.
 * @throws Error if the app has no commands, unless `allowEmpty` is set.
 * @throws Error if a command with `install` or `contexts` is published to one server.
 * @throws Error if Discord rejects a command, with its name and the reasons.
 *
 * @example
 * ```ts
 * await deployCommands({
 *   app,
 *   applicationId: process.env.DISCORD_APPLICATION_ID!,
 *   token: process.env.DISCORD_TOKEN!,
 *   scope: { guildId: process.env.DISCORD_GUILD_ID! },
 * });
 * ```
 */
export async function deployCommands({
  app,
  applicationId,
  token,
  scope,
  allowEmpty = false,
  fetch: send = fetch,
}: DeployCommandsOptions): Promise<APIApplicationCommand[]> {
  const commands = app.commandData();
  if (
    scope !== "global" &&
    commands.some((command) => command.contexts || command.integration_types)
  ) {
    throw new Error("Commands with `install` or `contexts` can only be published globally");
  }
  if (commands.length === 0 && !allowEmpty) {
    throw new Error("Refusing to deploy an empty command registry without allowEmpty: true");
  }

  const target = scope === "global" ? "commands" : `guilds/${scope.guildId}/commands`;
  const response = await request(
    send,
    `https://discord.com/api/v10/applications/${applicationId}/${target}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bot ${token}` },
      body: JSON.stringify(commands),
    },
    { action: "command deployment", longestLimit: 60_000, sent: commands },
  );
  return (await response.json()) as APIApplicationCommand[];
}
