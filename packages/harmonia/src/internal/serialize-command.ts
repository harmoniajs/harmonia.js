import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandOption,
  type APIApplicationCommandSubcommandOption,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { OptionData, OptionDescriptor } from "../option-descriptor.js";

interface Subcommand {
  readonly name: string;
  readonly description: string;
  readonly options?: Record<string, OptionDescriptor<any, any>>;
  readonly autocomplete?: object;
  readonly run?: unknown;
}

interface Group {
  readonly name: string;
  readonly description: string;
  readonly commands: readonly Subcommand[];
}

interface SlashCommand extends Subcommand {
  readonly commands?: readonly Subcommand[];
  readonly groups?: readonly Group[];
}

/** Settings that Discord only accepts on the root command. */
const rootSettings = ["contexts", "integrationTypes", "install"];

/** Converts a slash command from either runtime to Discord's format. */
export function serializeSlash(
  command: SlashCommand,
): RESTPostAPIChatInputApplicationCommandsJSONBody {
  const { name, description, commands = [], groups = [] } = command;
  const options: APIApplicationCommandOption[] = [
    ...commands.map((child) => subcommand(name, child)),
    ...groups.map((group) => ({
      type: ApplicationCommandOptionType.SubcommandGroup as const,
      name: group.name,
      description: group.description,
      options: group.commands.map((child) => subcommand(`${name} ${group.name}`, child)),
    })),
  ];
  if (command.run) options.push(...basicOptions(command));
  return { type: ApplicationCommandType.ChatInput, name, description, options };
}

function subcommand(parent: string, child: Subcommand): APIApplicationCommandSubcommandOption {
  const { name, description } = child;
  if (!child.run) throw new Error(`Subcommand ${parent} ${name} must define run`);
  if (rootSettings.some((key) => Reflect.get(child, key) !== undefined))
    throw new Error(
      `Set contexts and installation types on the root command for ${parent} ${name}`,
    );
  return {
    type: ApplicationCommandOptionType.Subcommand,
    name,
    description,
    options: basicOptions(child),
  };
}

function basicOptions({ options = {}, autocomplete = {} }: Subcommand) {
  return Object.entries(options).map(([key, option]) => {
    const data = option.toJSON(key);
    return basicOption({ ...data, autocomplete: key in autocomplete || data.autocomplete });
  });
}

function basicOption(data: OptionData & { name: string }): APIApplicationCommandBasicOption {
  return {
    type: data.type,
    name: data.name,
    description: data.description,
    required: data.required,
    autocomplete: data.autocomplete,
    choices: data.choices,
    min_length: data.minLength,
    max_length: data.maxLength,
    min_value: data.minValue,
    max_value: data.maxValue,
    channel_types: data.channelTypes,
  } as APIApplicationCommandBasicOption;
}
