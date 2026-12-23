import type {
  ApplicationIntegrationType,
  InteractionContextType,
  RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";

export interface CommandAvailability {
  /**
   * Where the app must be installed for the command to appear. Subcommands can't set this.
   *
   * @defaultValue The app's installation settings in the developer portal.
   */
  readonly integrationTypes?: readonly ApplicationIntegrationType[];
  /**
   * Where the command can be used: servers, DMs with the bot, or other DMs. Subcommands can't set
   * this.
   *
   * @defaultValue Everywhere the app's installation allows.
   */
  readonly contexts?: readonly InteractionContextType[];
}

interface Route extends CommandAvailability {
  readonly commandKind: "slash" | "message" | "user";
  readonly name: string;
}

/** An entry whose definition is for one kind of command. */
type Of<Entry extends { definition: Route }, Kind> = Omit<Entry, "definition"> & {
  definition: Entry["definition"] & { commandKind: Kind };
};

export class CommandRegistry<Entry extends { definition: Route }> {
  private readonly routes = new Map<string, Entry>();

  add(entry: Entry): void {
    const { commandKind, name } = entry.definition;
    const key = `${commandKind}:${name}`;
    if (!name.length || name.length > 32)
      throw new Error("Command names must be 1 to 32 characters");
    if (this.routes.has(key)) throw new Error(`Duplicate application command: ${name}`);
    this.routes.set(key, entry);
  }

  get<Kind extends Route["commandKind"]>(kind: Kind, name: string): Of<Entry, Kind> | undefined {
    return this.routes.get(`${kind}:${name}`) as Of<Entry, Kind> | undefined;
  }

  serialize(
    serialize: (command: Entry["definition"]) => RESTPostAPIApplicationCommandsJSONBody,
  ): RESTPostAPIApplicationCommandsJSONBody[] {
    if (this.routes.size > 100)
      throw new Error("Discord permits at most 100 application commands per scope");
    return Array.from(this.routes.values(), ({ definition }) => {
      const data = serialize(definition);
      if (definition.integrationTypes) data.integration_types = [...definition.integrationTypes];
      if (definition.contexts) data.contexts = [...definition.contexts];
      return data;
    });
  }
}
