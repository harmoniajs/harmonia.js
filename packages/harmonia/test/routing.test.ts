import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";

import {
  ApplicationCommandOptionType,
  Events,
  type AutocompleteInteraction,
  type Client,
} from "discord.js";

import { command, type AutocompleteChoice } from "../src/commands.js";
import { Harmonia } from "../src/harmonia.js";
import { defineModule } from "../src/modules.js";
import { option } from "../src/options.js";
import { createMemoryStore } from "../src/stores/memory.js";

interface AutocompleteFixtureData {
  id: string;
  commandName: string;
  user: { id: string };
  responded: boolean;
  options: {
    data: readonly {
      name: string;
      type: ApplicationCommandOptionType;
      value: string;
      focused: boolean;
    }[];
    getSubcommandGroup(required: boolean): null;
    getSubcommand(required: boolean): null;
    getFocused(required: true): {
      name: string;
      type: ApplicationCommandOptionType;
      value: string;
      focused: true;
    };
  };
  isAutocomplete(): boolean;
  respond(choices: readonly AutocompleteChoice[]): Promise<void>;
}

interface AutocompleteInteractionFixture {
  interaction: AutocompleteInteraction;
  response: Promise<readonly AutocompleteChoice[]>;
}

function clientFixture(): Client {
  const emitter = new EventEmitter();
  // SAFETY: routing tests use only Client's EventEmitter-compatible on/off/emit methods.
  return emitter as Client;
}

function autocompleteFixture(): AutocompleteInteractionFixture {
  let resolveResponse: (choices: readonly AutocompleteChoice[]) => void = () => undefined;
  const response = new Promise<readonly AutocompleteChoice[]>((resolve) => {
    resolveResponse = resolve;
  });
  const focused = {
    name: "city-id",
    type: ApplicationCommandOptionType.String,
    value: "pa",
    focused: true,
  } as const;
  const interaction: AutocompleteFixtureData = {
    id: "autocomplete",
    commandName: "search",
    user: { id: "user" },
    responded: false,
    options: {
      data: [focused],
      getSubcommandGroup: () => null,
      getSubcommand: () => null,
      getFocused: () => focused,
    },
    isAutocomplete: () => true,
    async respond(choices) {
      interaction.responded = true;
      resolveResponse(choices);
    },
  };
  // SAFETY: autocomplete tests exercise only the AutocompleteInteraction members implemented above.
  return { interaction: interaction as AutocompleteInteraction, response };
}

describe("interaction routing", () => {
  test("routes autocomplete aliases, restores object keys, and caps choices", async () => {
    let resolveOptions: (options: { readonly cityId?: string }) => void = () => undefined;
    const receivedOptions = new Promise<{ readonly cityId?: string }>((resolve) => {
      resolveOptions = resolve;
    });
    const search = command({
      name: "search",
      description: "Search cities",
      options: {
        cityId: option.string("City", { name: "city-id" }),
      },
      autocomplete: {
        cityId({ options, value }) {
          resolveOptions(options);
          return Array.from({ length: 30 }, (_, index) => ({
            name: `${value}-${index}`,
            value: `${value}-${index}`,
          }));
        },
      },
      run: () => undefined,
    });
    const app = new Harmonia({
      state: createMemoryStore(),
      logger: () => ({ debug() {}, info() {}, warn() {}, error() {} }),
      modules: [defineModule({ commands: [search] })],
    });
    const client = clientFixture();
    const detach = await app.attach(client);
    const fixture = autocompleteFixture();

    client.emit(Events.InteractionCreate, fixture.interaction);
    const choices = await fixture.response;

    expect(await receivedOptions).toEqual({ cityId: "pa" });
    expect(choices).toHaveLength(25);
    expect(choices[0]).toEqual({ name: "pa-0", value: "pa-0" });
    await detach();
  });
});
