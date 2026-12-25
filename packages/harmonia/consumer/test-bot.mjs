import assert from "node:assert/strict";

import * as gateway from "harmonia.js";
import * as http from "harmonia.js/http";
import { testBot as testHttpBot } from "harmonia.js/http/testing";
import { testBot } from "harmonia.js/testing";
import * as ui from "harmonia.js/ui";

/** Guards, buttons and tasks only work if the test bot runs on the same copy of the library. */
function createModule({ allow, button, command, deny, guard, task }) {
  const remind = task({ id: "remind", run: ({ bot }) => bot.send("7", "Stretch!") });
  const later = button({
    id: "later",
    async run() {
      await remind.schedule({ in: "1h" });
      return "I'll remind you.";
    },
  });
  const greet = command({
    name: "greet",
    description: "Greet",
    guards: [
      guard(({ interaction }) => {
        const { username } = interaction.user ?? interaction.member.user;
        return username === "sam" ? allow({ username }) : deny("Who are you?");
      }),
    ],
    run: ({ guards }) => ({
      content: `Hello, ${guards.username}!`,
      components: [ui.row(later({ label: "Remind me" }))],
    }),
  });
  return { commands: [greet], components: [later], tasks: [remind] };
}

for (const bot of [
  testBot({ modules: [createModule(gateway)] }),
  testHttpBot({ modules: [createModule(http)] }),
]) {
  const reply = await bot.command("greet", {}, { as: { username: "sam" } });
  assert.equal(reply.content, "Hello, sam!");
  assert.equal((await bot.command("greet")).content, "Who are you?");

  assert.equal((await reply.click("Remind me")).content, "I'll remind you.");
  await bot.runTasks();
  assert.equal(bot.messages[0].content, "Stretch!");
}
