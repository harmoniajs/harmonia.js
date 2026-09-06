import { describe, expect, test } from "bun:test";
import { ApplicationCommandOptionType, ApplicationCommandType } from "discord.js";

import { command, messageCommand, userCommand } from "../src/commands.js";
import { Harmonia } from "../src/harmonia.js";
import { defineModule } from "../src/modules.js";
import { option } from "../src/options.js";
import { createMemoryStore } from "../src/stores/memory.js";

function wireValue<Value>(value: Value): Value {
  return JSON.parse(JSON.stringify(value));
}

describe("command serialization", () => {
  test("serializes direct and grouped subcommands with configured option names", () => {
    const inspect = command({
      name: "inspect",
      description: "Inspect a user",
      options: {
        userId: option.string("User ID", { name: "user-id", minLength: 2 }),
        count: option.integer("Count", { maxValue: 5 }).optional(),
      },
      autocomplete: {
        userId: ({ value }) => [{ name: value, value }],
      },
      run: () => undefined,
    });
    const ban = command({
      name: "ban",
      description: "Ban a user",
      run: () => undefined,
    });
    const root = command({
      name: "admin",
      description: "Administration",
      commands: [inspect],
      groups: [
        command.group({
          name: "moderation",
          description: "Moderation tools",
          commands: [ban],
        }),
      ],
    });
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: [defineModule({ commands: [root] })],
    });

    expect(wireValue(app.commandData())).toEqual([
      {
        type: ApplicationCommandType.ChatInput,
        name: "admin",
        description: "Administration",
        options: [
          {
            type: ApplicationCommandOptionType.Subcommand,
            name: "inspect",
            description: "Inspect a user",
            options: [
              {
                type: ApplicationCommandOptionType.String,
                name: "user-id",
                description: "User ID",
                required: true,
                autocomplete: true,
                min_length: 2,
              },
              {
                type: ApplicationCommandOptionType.Integer,
                name: "count",
                description: "Count",
                required: false,
                max_value: 5,
              },
            ],
          },
          {
            type: ApplicationCommandOptionType.SubcommandGroup,
            name: "moderation",
            description: "Moderation tools",
            options: [
              {
                type: ApplicationCommandOptionType.Subcommand,
                name: "ban",
                description: "Ban a user",
                options: [],
              },
            ],
          },
        ],
      },
    ]);
  });

  test("serializes user and message commands", () => {
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: [
        defineModule({
          commands: [
            userCommand({ name: "User details", run: () => undefined }),
            messageCommand({ name: "Quote", run: () => undefined }),
          ],
        }),
      ],
    });

    expect(app.commandData()).toEqual([
      { name: "User details", type: ApplicationCommandType.User },
      { name: "Quote", type: ApplicationCommandType.Message },
    ]);
  });

  test("rejects duplicate and over-limit registries", () => {
    const duplicate = command({ name: "same", description: "Same", run: () => undefined });
    expect(
      () =>
        new Harmonia({
          state: createMemoryStore(),
          modules: [defineModule({ commands: [duplicate, duplicate] })],
        }),
    ).toThrow("Duplicate application command");

    const commands = Array.from({ length: 101 }, (_, index) =>
      command({ name: `command-${index}`, description: "Command", run: () => undefined }),
    );
    const app = new Harmonia({
      state: createMemoryStore(),
      modules: [defineModule({ commands })],
    });
    expect(() => app.commandData()).toThrow("at most 100");
  });
});
