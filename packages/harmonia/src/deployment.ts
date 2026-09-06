import { REST, Routes, type APIApplicationCommand } from "discord.js";

import type { Harmonia } from "./harmonia.js";

export type DeploymentScope = "global" | { guildId: string };

export interface DeployCommandsOptions {
  app: Harmonia;
  applicationId: string;
  token: string;
  scope: DeploymentScope;
  allowEmpty?: boolean;
  rest?: Pick<REST, "put">;
}

export async function deployCommands({
  app,
  applicationId,
  token,
  scope,
  allowEmpty = false,
  rest: suppliedRest,
}: DeployCommandsOptions): Promise<APIApplicationCommand[]> {
  const commands = app.commandData();
  if (commands.length === 0 && !allowEmpty) {
    throw new Error("Refusing to deploy an empty command registry without allowEmpty: true");
  }

  const route =
    scope === "global"
      ? Routes.applicationCommands(applicationId)
      : Routes.applicationGuildCommands(applicationId, scope.guildId);
  const rest = suppliedRest ?? new REST({ version: "10" }).setToken(token);
  // SAFETY: Discord's bulk application-command endpoint returns application command records.
  return (await rest.put(route, { body: commands })) as APIApplicationCommand[];
}
