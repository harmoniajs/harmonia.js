import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  PermissionFlagsBits,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandOption,
  type APIApplicationCommandSubcommandOption,
  type RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type {
  CommandSettings,
  CommandTranslation,
  OptionTranslation,
  PermissionName,
  Translation,
  Translations,
} from "../command-settings.js";
import type { OptionData, OptionDescriptor } from "../option-descriptor.js";

interface Described {
  readonly name: string;
  readonly description: string;
  readonly translations?: Translations<Translation>;
}

interface Subcommand extends Described {
  readonly options?: Record<string, OptionDescriptor<any, any>>;
  readonly autocomplete?: object;
  readonly translations?: Translations<CommandTranslation>;
  readonly run?: unknown;
}

interface Group extends Described {
  readonly commands: readonly Subcommand[];
}

interface ContextCommand extends CommandSettings {
  readonly commandKind: "message" | "user";
  readonly name: string;
}

interface SlashCommand extends Subcommand, Omit<CommandSettings, "translations"> {
  readonly commandKind: "slash";
  readonly commands?: readonly Subcommand[];
  readonly groups?: readonly Group[];
}

/** Settings that Discord only accepts on the root command. */
const rootSettings = ["contexts", "install", "integrationTypes", "nsfw", "permissions"];

/** Converts a command from either runtime to Discord's format. */
export function serializeCommand(
  command: ContextCommand | SlashCommand,
): RESTPostAPIApplicationCommandsJSONBody {
  const { name, permissions, nsfw } = command;
  const settings = {
    default_member_permissions: permissions && permissionBits(permissions),
    nsfw,
  };
  if (command.commandKind !== "slash") {
    const { Message, User } = ApplicationCommandType;
    return {
      ...settings,
      type: command.commandKind === "user" ? User : Message,
      name,
      name_localizations: translate(command.translations, (text) => text.name),
    };
  }

  const { commands = [], groups = [], run } = command;
  const options: APIApplicationCommandOption[] = [
    ...commands.map((child) => subcommand(name, child)),
    ...groups.map((group) => ({
      ...describe(group),
      type: ApplicationCommandOptionType.SubcommandGroup as const,
      options: group.commands.map((child) => subcommand(`${name} ${group.name}`, child)),
    })),
  ];
  if (run) options.push(...basicOptions(command));
  return { ...settings, ...describe(command), type: ApplicationCommandType.ChatInput, options };
}

function permissionBits(permissions: readonly PermissionName[]): string {
  return String(permissions.reduce((bits, name) => bits | PermissionFlagsBits[name], 0n));
}

function subcommand(parent: string, child: Subcommand): APIApplicationCommandSubcommandOption {
  const path = `${parent} ${child.name}`;
  if (!child.run) throw new Error(`Subcommand ${path} must define run`);
  const misplaced = rootSettings.find((key) => Reflect.get(child, key) !== undefined);
  if (misplaced)
    throw new Error(`Subcommand ${path} can't set \`${misplaced}\`, only its root command can`);
  return {
    ...describe(child),
    type: ApplicationCommandOptionType.Subcommand,
    options: basicOptions(child),
  };
}

function basicOptions({ options = {}, autocomplete = {}, translations }: Subcommand) {
  return Object.entries(options).map(([key, option]) => {
    const data = option.toJSON(key);
    return basicOption({
      ...data,
      autocomplete: key in autocomplete || data.autocomplete,
      translations: translate(translations, (text) => text.options?.[key]),
    });
  });
}

function basicOption(
  data: OptionData & Described & { translations?: Translations<OptionTranslation> },
): APIApplicationCommandBasicOption {
  return {
    ...describe(data),
    type: data.type,
    required: data.required,
    autocomplete: data.autocomplete,
    choices: data.choices?.map((choice) => ({
      name_localizations: translate(data.translations, (text) => text.choices?.[choice.value]),
      ...choice,
    })),
    min_length: data.minLength,
    max_length: data.maxLength,
    min_value: data.minValue,
    max_value: data.maxValue,
    channel_types: data.channelTypes,
  } as APIApplicationCommandBasicOption;
}

function describe({ name, description, translations }: Described) {
  return {
    name,
    name_localizations: translate(translations, (text) => text.name),
    description,
    description_localizations: translate(translations, (text) => text.description),
  };
}

/** Picks one part of every translation, leaving out the languages that don't have it. */
function translate<Text, Part>(
  translations: Translations<Text> | undefined,
  read: (text: Text) => Part | undefined,
): Translations<Part> | undefined {
  const parts = Object.entries(translations ?? {})
    .map(([language, text]) => [language, text && read(text)] as const)
    .filter(([, part]) => part !== undefined);
  return parts.length ? Object.fromEntries(parts) : undefined;
}
