import { describe, expect, test } from "bun:test";
import { REST } from "discord.js";

import { deployCommands, type DeploymentScope } from "../src/deployment.js";
import { Harmonia } from "../src/harmonia.js";
import { createMemoryStore } from "../src/stores/memory.js";

interface RestCall {
  route: string;
  body: string | undefined;
}

function appFixture(): Harmonia {
  return new Harmonia({ modules: [], state: createMemoryStore() });
}

function restFixture(calls: RestCall[]): Pick<REST, "put"> {
  return {
    async put(route, options) {
      calls.push({ route: String(route), body: JSON.stringify(options?.body) });
      return [];
    },
  };
}

describe("command deployment", () => {
  test("refuses empty replacement unless explicitly allowed", async () => {
    const calls: RestCall[] = [];
    await expect(
      deployCommands({
        app: appFixture(),
        applicationId: "app",
        token: "token",
        scope: "global",
        rest: restFixture(calls),
      }),
    ).rejects.toThrow("allowEmpty: true");
    expect(calls).toHaveLength(0);
  });

  test("replaces only the explicit scope", async () => {
    const cases = [
      ["global", "/applications/app/commands"],
      [{ guildId: "guild" }, "/applications/app/guilds/guild/commands"],
    ] satisfies readonly [DeploymentScope, string][];
    for (const [scope, expectedRoute] of cases) {
      const calls: RestCall[] = [];
      await deployCommands({
        app: appFixture(),
        applicationId: "app",
        token: "token",
        scope,
        allowEmpty: true,
        rest: restFixture(calls),
      });

      expect(calls).toEqual([{ route: expectedRoute, body: "[]" }]);
    }
  });
});
