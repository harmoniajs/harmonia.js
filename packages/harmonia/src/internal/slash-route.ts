import { ApplicationCommandOptionType } from "discord-api-types/v10";

interface Command<Child> {
  readonly name: string;
  readonly run?: unknown;
  readonly commands?: readonly Child[];
  readonly groups?: readonly { readonly name: string; readonly commands: readonly Child[] }[];
}

interface SentOption {
  readonly name: string;
  readonly type: ApplicationCommandOptionType;
  readonly options?: readonly SentOption[];
}

type Nested =
  | ApplicationCommandOptionType.Subcommand
  | ApplicationCommandOptionType.SubcommandGroup;

/** The slash command or subcommand that an interaction is for. */
export interface SlashRoute<Child extends Command<Child>, Option> {
  /** Its full name, such as `config roles add`. */
  readonly path: string;
  /** The names in it. */
  readonly names: readonly string[];
  readonly command: Child & { readonly run: NonNullable<Child["run"]> };
  /** The options sent to it. */
  readonly options: readonly Exclude<Option, { type: Nested }>[];
}

/** Follows the subcommands in an interaction to the one that handles it. */
export function findRoute<Child extends Command<Child>, Option extends SentOption>(
  root: Child,
  sent: readonly Option[] = [],
): SlashRoute<Child, Option> | undefined {
  const names = [root.name];
  let options: readonly SentOption[] = sent;
  for (let first = options[0]; first && isNested(first); first = options[0]) {
    names.push(first.name);
    options = first.options ?? [];
  }

  const [name, group] = names.slice(1).toReversed();
  const children = group
    ? root.groups?.find((entry) => entry.name === group)?.commands
    : root.commands;
  const command = name ? children?.find((child) => child.name === name) : root;
  if (!command?.run) return undefined;
  return {
    path: names.join(" "),
    names,
    command: command as SlashRoute<Child, Option>["command"],
    options: options as SlashRoute<Child, Option>["options"],
  };
}

function isNested({ type }: SentOption) {
  return (
    type === ApplicationCommandOptionType.Subcommand ||
    type === ApplicationCommandOptionType.SubcommandGroup
  );
}
