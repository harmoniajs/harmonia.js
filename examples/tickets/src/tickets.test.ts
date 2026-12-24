import { expect, test } from "bun:test";
import { ChannelType } from "harmonia.js/enums";
import { testBot, type TestRequest } from "harmonia.js/testing";
import tickets from "./tickets";

test("starts a private thread with the team", async () => {
  const requests: TestRequest[] = [];
  const bot = testBot({
    modules: [tickets],
    onRequest(request) {
      requests.push(request);
      const guild_id = bot.client.guilds.cache.firstKey();
      if (request.path.endsWith("/threads")) return { ...request.body, id: "7", guild_id };
    },
  });

  const message = await bot.command("tickets", { team: { id: "2", name: "Support" } });
  const form = await message.click("Open a ticket", { as: { id: "3", username: "sam" } });
  const reply = await form.submit({ subject: "Can't log in", details: "I forgot my password." });
  expect(reply.ephemeral).toBe(true);
  expect(reply.content).toBe("Your ticket is open: <#7>");

  const [thread, ticket] = requests;
  expect(thread?.body).toMatchObject({ name: "Can't log in", type: ChannelType.PrivateThread });
  expect(ticket?.path).toBe("/channels/7/messages");
  expect(ticket?.body.content).toBe("<@&2>, <@3> needs help.\n>>> I forgot my password.");
});
