import { describe, expect, test } from "bun:test";

import {
  ApplicationCommandOptionType,
  ChannelType,
  ComponentType,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";

import { field } from "../src/fields.js";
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
  // SAFETY: option tests invoke only the resolver method supplied by each fixture.
  return { options } as ChatInputCommandInteraction;
}

function modalInteraction(values: Record<string, string>): ModalSubmitInteraction {
  // SAFETY: field tests invoke only fields.getTextInputValue, which this fixture implements.
  return {
    fields: {
      getTextInputValue(customId: string) {
        return values[customId] ?? "";
      },
    },
  } as ModalSubmitInteraction;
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

describe("modal fields", () => {
  test("serializes short and paragraph fields as plain Discord components", () => {
    expect(field.text("Title", { placeholder: "A title", maxLength: 80 }).toJSON("title")).toEqual({
      type: ComponentType.TextInput,
      style: TextInputStyle.Short,
      custom_id: "title",
      label: "Title",
      required: true,
      placeholder: "A title",
      max_length: 80,
    });
    expect(field.paragraph("Body", { customId: "content", minLength: 10 }).toJSON()).toEqual({
      type: ComponentType.TextInput,
      style: TextInputStyle.Paragraph,
      custom_id: "content",
      label: "Body",
      required: true,
      min_length: 10,
    });
  });

  test("extracts required fields and maps empty optional fields to undefined", () => {
    const interaction = modalInteraction({ title: "Release", notes: "" });
    const title: string = field.text("Title").extract(interaction, "title");
    const notes: string | undefined = field
      .paragraph("Notes")
      .optional()
      .extract(interaction, "notes");

    expect(title).toBe("Release");
    expect(notes).toBeUndefined();
    expect(field.text("Notes").optional().toJSON("notes").required).toBeFalse();
  });
});
