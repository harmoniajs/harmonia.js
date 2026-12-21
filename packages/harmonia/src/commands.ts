import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandOption,
  type RESTPostAPIApplicationCommandsJSONBody,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type MessageContextMenuCommandInteraction,
  type UserContextMenuCommandInteraction,
} from "discord.js";

import type { BoundMake, BoundOpen } from "./components.js";
import type { CommandAvailability } from "./internal/command-registry.js";
import type { AnyGuard, GuardExtensions } from "./guards.js";
import {
  type OptionData,
  type OptionDescriptor,
  type OptionValue,
  type OptionValues,
} from "./options.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";
import type { BoundMount, ViewResponse } from "./integrations.js";

export type OptionMap = Record<string, OptionDescriptor<any>>;
export type CommandResponse = ResponseValue | WrappedResponse | ViewResponse;

export interface CommandBaseContext<Interaction> {
  interaction: Interaction;
  make: BoundMake;
  open: BoundOpen;
  mount: BoundMount;
}

export type SlashCommandContext<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
> = CommandBaseContext<ChatInputCommandInteraction> &
  GuardExtensions<Guards> & { options: OptionValues<Options> };

type AutocompleteWireValue<Descriptor> =
  Exclude<OptionValue<Descriptor>, undefined> extends string | number | boolean
    ? Exclude<OptionValue<Descriptor>, undefined>
    : string;

export type AutocompleteOptionValues<Options extends OptionMap> = Partial<{
  [Key in keyof Options]: AutocompleteWireValue<Options[Key]>;
}>;

type AutocompleteValue<Descriptor> = Extract<
  Exclude<OptionValue<Descriptor>, undefined>,
  string | number
>;

type AutocompleteKey<Options extends OptionMap> = {
  [Key in keyof Options]: AutocompleteValue<Options[Key]> extends never ? never : Key;
}[keyof Options];

export type AutocompleteContext<
  Options extends OptionMap,
  Key extends AutocompleteKey<Options> = AutocompleteKey<Options>,
> = {
  interaction: AutocompleteInteraction;
  options: AutocompleteOptionValues<Options>;
  value: AutocompleteValue<Options[Key]>;
};

export interface AutocompleteChoice<Value extends string | number = string | number> {
  name: string;
  value: Value;
}

export type AutocompleteHandlers<Options extends OptionMap> = Partial<{
  [Key in AutocompleteKey<Options>]: (
    context: AutocompleteContext<Options, Key>,
  ) =>
    | readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]
    | Promise<readonly AutocompleteChoice<AutocompleteValue<Options[Key]>>[]>;
}>;

export interface SlashLeafConfig<
  Options extends OptionMap,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  name: string;
  description: string;
  options?: Options;
  guards?: Guards;
  autocomplete?: AutocompleteHandlers<Options>;
  defer?: boolean;
  ephemeral?: boolean;
  onError?: (
    context: CommandBaseContext<ChatInputCommandInteraction> & {
      options: OptionValues<Options>;
      /** The thrown value, or an `Error` with it as `cause` if it isn't one. */
      error: Error;
    },
  ) => CommandResponse | Promise<CommandResponse>;
  run(context: SlashCommandContext<Options, Guards>): CommandResponse | Promise<CommandResponse>;
  commands?: never;
  groups?: never;
}

export interface SlashRootConfig extends CommandAvailability {
  name: string;
  description: string;
  commands?: readonly AnySlashCommandDefinition[];
  groups?: readonly CommandGroupDefinition[];
  options?: never;
  guards?: never;
  autocomplete?: never;
  defer?: never;
  ephemeral?: never;
  onError?: never;
  run?: never;
}

export interface SlashCommandDefinition<
  Options extends OptionMap = OptionMap,
  Guards extends readonly AnyGuard[] | undefined = readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  readonly commandKind: "slash";
  readonly name: string;
  readonly description: string;
  readonly options?: Options;
  readonly guards?: Guards;
  readonly autocomplete?: AutocompleteHandlers<Options>;
  readonly defer?: boolean;
  readonly ephemeral?: boolean;
  readonly onError?: SlashLeafConfig<Options, Guards>["onError"];
  readonly run?: SlashLeafConfig<Options, Guards>["run"];
  readonly commands?: readonly SlashCommandDefinition[];
  readonly groups?: readonly CommandGroupDefinition[];
}

export interface CommandGroupDefinition {
  readonly commandKind: "group";
  readonly name: string;
  readonly description: string;
  readonly commands: readonly AnySlashCommandDefinition[];
}

export type AnySlashCommandDefinition = SlashCommandDefinition<any, any>;

export interface CommandFactory {
  <
    const Options extends OptionMap = Record<never, never>,
    const Guards extends readonly AnyGuard[] | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards>,
  ): SlashCommandDefinition<Options, Guards>;
  (config: SlashRootConfig): SlashCommandDefinition;
  group(config: Omit<CommandGroupDefinition, "commandKind">): CommandGroupDefinition;
}

export const command: CommandFactory = Object.assign(
  <
    const Options extends OptionMap = Record<never, never>,
    const Guards extends readonly AnyGuard[] | undefined = undefined,
  >(
    config: SlashLeafConfig<Options, Guards> | SlashRootConfig,
  ): SlashCommandDefinition<Options, Guards> => {
    validateName(config.name, "Command");
    if (!("run" in config) && !config.commands?.length && !config.groups?.length) {
      throw new Error(`Command ${config.name} must define run, commands, or groups`);
    }
    // SAFETY: overloads admit only leaf or structural root configs, both represented by this descriptor.
    return { ...config, commandKind: "slash" } as SlashCommandDefinition<Options, Guards>;
  },
  {
    group(config: Omit<CommandGroupDefinition, "commandKind">): CommandGroupDefinition {
      validateName(config.name, "Command group");
      if (!config.commands.length)
        throw new Error(`Command group ${config.name} must contain commands`);
      return { ...config, commandKind: "group" };
    },
  },
);

interface ContextCommandConfig<
  Interaction,
  Guards extends readonly AnyGuard[] | undefined,
> extends CommandAvailability {
  name: string;
  guards?: Guards;
  defer?: boolean;
  ephemeral?: boolean;
  onError?: (
    context: CommandBaseContext<Interaction> & {
      target: InteractionTarget<Interaction>;
      /** The thrown value, or an `Error` with it as `cause` if it isn't one. */
      error: Error;
    },
  ) => CommandResponse | Promise<CommandResponse>;
  run(
    context: CommandBaseContext<Interaction> &
      GuardExtensions<Guards> & { target: InteractionTarget<Interaction> },
  ): CommandResponse | Promise<CommandResponse>;
}

export type InteractionTarget<Interaction> = Interaction extends UserContextMenuCommandInteraction
  ? UserContextMenuCommandInteraction["targetUser"]
  : Interaction extends MessageContextMenuCommandInteraction
    ? MessageContextMenuCommandInteraction["targetMessage"]
    : never;

export interface ContextCommandDefinition<
  Kind extends "user" | "message",
  Interaction,
  Guards extends readonly AnyGuard[] | undefined,
> extends ContextCommandConfig<Interaction, Guards> {
  readonly commandKind: Kind;
}

export type UserCommandDefinition<Guards extends readonly AnyGuard[] | undefined = any> =
  ContextCommandDefinition<"user", UserContextMenuCommandInteraction, Guards>;

export type MessageCommandDefinition<Guards extends readonly AnyGuard[] | undefined = any> =
  ContextCommandDefinition<"message", MessageContextMenuCommandInteraction, Guards>;

export function userCommand<const Guards extends readonly AnyGuard[] | undefined = undefined>(
  config: ContextCommandConfig<UserContextMenuCommandInteraction, Guards>,
): UserCommandDefinition<Guards> {
  return { ...config, commandKind: "user" };
}

export function messageCommand<const Guards extends readonly AnyGuard[] | undefined = undefined>(
  config: ContextCommandConfig<MessageContextMenuCommandInteraction, Guards>,
): MessageCommandDefinition<Guards> {
  return { ...config, commandKind: "message" };
}

export type AnyCommandDefinition =
  | AnySlashCommandDefinition
  | UserCommandDefinition<any>
  | MessageCommandDefinition<any>;

export function serializeCommand(
  command: AnyCommandDefinition,
): RESTPostAPIApplicationCommandsJSONBody {
  if (command.commandKind === "user") {
    return { name: command.name, type: ApplicationCommandType.User };
  }
  if (command.commandKind === "message") {
    return { name: command.name, type: ApplicationCommandType.Message };
  }

  const options: APIApplicationCommandOption[] = [];
  for (const child of command.commands ?? []) {
    validateSubcommand(command.name, child);
    options.push({
      type: ApplicationCommandOptionType.Subcommand,
      name: child.name,
      description: child.description,
      options: serializeOptions(child),
    });
  }
  for (const group of command.groups ?? []) {
    options.push({
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: group.name,
      description: group.description,
      options: group.commands.map((child) => {
        validateSubcommand(`${command.name} ${group.name}`, child);
        return {
          type: ApplicationCommandOptionType.Subcommand,
          name: child.name,
          description: child.description,
          options: serializeOptions(child),
        };
      }),
    });
  }

  if (command.run) options.push(...serializeOptions(command));
  return {
    type: ApplicationCommandType.ChatInput,
    name: command.name,
    description: command.description,
    options,
  };
}

function validateSubcommand(parent: string, child: AnySlashCommandDefinition): void {
  if (!child.run) throw new Error(`Subcommand ${parent} ${child.name} must define run`);
  if (child.contexts || child.integrationTypes)
    throw new Error(
      `Set contexts and integration types on the root command for ${parent} ${child.name}`,
    );
}

export function serializeOptions(
  command: SlashCommandDefinition,
): APIApplicationCommandBasicOption[] {
  return Object.entries(command.options ?? {}).map(([key, descriptor]) => {
    const data = descriptor.toJSON(key);
    const autocomplete = key in (command.autocomplete ?? {}) ? true : data.autocomplete;
    return optionToApi({ ...data, autocomplete });
  });
}

function optionToApi(data: OptionData & { name: string }): APIApplicationCommandBasicOption {
  // SAFETY: OptionData excludes subcommands and only carries fields valid for Discord basic options.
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

function validateName(name: string, kind: string): void {
  if (!name.length) throw new Error(`${kind} name cannot be empty`);
}
