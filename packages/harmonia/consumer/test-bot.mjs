import assert from "node:assert/strict";

import * as gateway from "harmonia.js";
import * as http from "harmonia.js/http";
import { testBot as testHttpBot } from "harmonia.js/http/testing";
import { testBot } from "harmonia.js/testing";

/** The guard's results only work if the test bot runs on the same copy of the library. */
const greetings = ({ allow, command, deny, guard }) => ({
  commands: [
    command({
      name: "greet",
      description: "Greet",
      guards: [
        guard(({ interaction }) => {
          const { username } = interaction.user ?? interaction.member.user;
          return username === "sam" ? allow({ username }) : deny("Who are you?");
        }),
      ],
      run: ({ guards }) => `Hello, ${guards.username}!`,
    }),
  ],
});

for (const bot of [
  testBot({ modules: [greetings(gateway)] }),
  testHttpBot({ modules: [greetings(http)] }),
]) {
  const reply = await bot.command("greet", {}, { as: { username: "sam" } });
  assert.equal(reply.content, "Hello, sam!");
  assert.equal((await bot.command("greet")).content, "Who are you?");
}
