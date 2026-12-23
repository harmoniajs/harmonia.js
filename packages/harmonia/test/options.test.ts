import { describe, expect, test } from "bun:test";

import {
  ApplicationCommandOptionType,
  ChannelType,
  type ChatInputCommandInteraction,
} from "discord.js";

import { option, type OptionValues, type PartialOptionValues } from "../src/options.js";

interface StringResolverFixture {
  getString(name: string, required: boolean): string | null;
}

interface IntegerResolverFixture {
  getInteger(name: string, required: boolean): number | null;
}

function commandInteraction(
  options: StringResolverFixture | IntegerResolverFixture,
): ChatInputCommandInteraction {
  return { options } as ChatInputCommandInteraction;
}

describe("command options", () => {
  test("serializes string configuration with an object-key fallback name", () => {
    const descriptor = option.string("What to search for", {
      choices: [{ name: "First", value: "first" }],
      minLength: 2,
      maxLength: 20,
    });

    expect(descriptor.toJSON("query")).toEqual({
      type: ApplicationCommandOptionType.String,
      name: "query",
      description: "What to search for",
      required: true,
      choices: [{ name: "First", value: "first" }],
      minLength: 2,
      maxLength: 20,
    });
  });

  test("uses configured names for serialization and extraction", () => {
    const calls: unknown[][] = [];
    const interaction = commandInteraction({
      getInteger(...args: unknown[]) {
        calls.push(args);
        return 4;
      },
    });
    const descriptor = option.integer("Count", { name: "amount", minValue: 1, maxValue: 5 });

    expect(descriptor.extract(interaction, "ignored")).toBe(4);
    expect(calls).toEqual([["amount", true]]);
    expect(descriptor.toJSON()).toEqual({
      type: ApplicationCommandOptionType.Integer,
      name: "amount",
      description: "Count",
      required: true,
      minValue: 1,
      maxValue: 5,
    });
  });

  test("optional and default descriptors handle missing values", () => {
    const calls: unknown[][] = [];
    const interaction = commandInteraction({
      getString(...args: unknown[]) {
        calls.push(args);
        return null;
      },
    });

    const optional = option.string("Query").optional();
    const withDefault = option.string("Query").default("all");

    const optionalValue: string | undefined = optional.extract(interaction, "query");
    const defaultValue: string = withDefault.extract(interaction, "query");
    expect(optionalValue).toBeUndefined();
    expect(defaultValue).toBe("all");
    expect(optional.toJSON("query").required).toBeFalse();
    expect(withDefault.toJSON("query").required).toBeFalse();
    expect(calls).toEqual([
      ["query", false],
      ["query", false],
    ]);
  });

  test("serializes every supported Discord option type", () => {
    const descriptors = [
      option.string("value"),
      option.integer("value"),
      option.number("value"),
      option.boolean("value"),
      option.user("value"),
      option.role("value"),
      option.channel("value", { channelTypes: [ChannelType.GuildText] }),
      option.mentionable("value"),
      option.attachment("value"),
    ];

    expect(descriptors.map((descriptor) => descriptor.toJSON("value").type)).toEqual([
      ApplicationCommandOptionType.String,
      ApplicationCommandOptionType.Integer,
      ApplicationCommandOptionType.Number,
      ApplicationCommandOptionType.Boolean,
      ApplicationCommandOptionType.User,
      ApplicationCommandOptionType.Role,
      ApplicationCommandOptionType.Channel,
      ApplicationCommandOptionType.Mentionable,
      ApplicationCommandOptionType.Attachment,
    ]);
    expect(descriptors[6]?.toJSON("value")).toMatchObject({
      channelTypes: [ChannelType.GuildText],
    });
  });

  test("option value helpers preserve handler values and allow autocomplete partials", () => {
    const descriptors = {
      query: option.string("Query"),
      limit: option.integer("Limit").optional(),
    };
    const values: OptionValues<typeof descriptors> = { query: "har", limit: undefined };
    const partial: PartialOptionValues<typeof descriptors> = { query: "ha" };

    expect(values).toEqual({ query: "har", limit: undefined });
    expect(partial).toEqual({ query: "ha" });
  });
});
