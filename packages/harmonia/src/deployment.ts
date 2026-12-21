import { REST, Routes, type APIApplicationCommand } from "discord.js";

import type { Harmonia } from "./harmonia.js";

/** Where to publish commands: everywhere, or in one server. */
export type DeploymentScope = "global" | { guildId: string };

/** Options for {@link deployCommands}. */
export interface DeployCommandsOptions {
  /** A `Harmonia` app, or a handler from `createHandler()`. */
  app: Pick<Harmonia, "commandData">;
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
  /** Replaces the default Discord.js REST client. It has to set its own token. */
  rest?: Pick<REST, "put">;
}

/**
 * Publishes an app's commands to Discord. This replaces every command in the scope, so commands
 * that aren't in the app are deleted.
 *
 * @param options - The app, its credentials and where to publish.
 * @returns The commands as Discord saved them.
 * @throws Error if the app has no commands, unless `allowEmpty` is set.
 * @throws Error if a command that sets contexts or installation types is published to one server.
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
  rest: suppliedRest,
}: DeployCommandsOptions): Promise<APIApplicationCommand[]> {
  const commands = app.commandData();
  if (
    scope !== "global" &&
    commands.some((command) => command.contexts || command.integration_types)
  ) {
    throw new Error("Command contexts and integration types require global deployment");
  }
  if (commands.length === 0 && !allowEmpty) {
    throw new Error("Refusing to deploy an empty command registry without allowEmpty: true");
  }

  const route =
    scope === "global"
      ? Routes.applicationCommands(applicationId)
      : Routes.applicationGuildCommands(applicationId, scope.guildId);
  const rest = suppliedRest ?? new REST({ version: "10" }).setToken(token);
  return (await rest.put(route, { body: commands })) as APIApplicationCommand[];
}
