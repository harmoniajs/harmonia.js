import { ApplicationCommandOptionType } from "discord-api-types/v10";
import type { AutocompleteOptionValues, OptionDescriptor } from "../option-descriptor.js";

type OptionMap = Record<string, OptionDescriptor<any, any>>;

interface SentOption {
  readonly name: string;
  readonly value?: string | number | boolean;
}

/** Finds the function that suggests values for the option with this name in Discord. */
export function findSuggester<Suggest>(
  name: string,
  options: OptionMap = {},
  suggesters: Readonly<Partial<Record<string, Suggest>>> = {},
): Suggest | undefined {
  const key = Object.keys(options).find((key) => options[key]?.toJSON(key).name === name);
  return key === undefined ? undefined : suggesters[key];
}

/** Reads the options filled in so far, by key. Until a command is sent, Discord sends numbers as text. */
export function readPartialOptions<Options extends OptionMap>(
  options: Options | undefined,
  sent: readonly SentOption[],
): AutocompleteOptionValues<Options> {
  const values = new Map(sent.map(({ name, value }) => [name, value]));
  const entries = Object.entries(options ?? {}).flatMap(([key, option]) => {
    const { name, type } = option.toJSON(key);
    const value = values.get(name);
    if (value === undefined) return [];
    const isNumber =
      type === ApplicationCommandOptionType.Integer || type === ApplicationCommandOptionType.Number;
    if (!isNumber) return [[key, value]];
    return value === "" ? [] : [[key, Number(value)]];
  });
  return Object.fromEntries(entries) as AutocompleteOptionValues<Options>;
}
