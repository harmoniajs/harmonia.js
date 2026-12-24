import { expect, test } from "bun:test";
import { ChannelType } from "harmonia.js/enums";
import { testBot, type TestRequest } from "harmonia.js/testing";
import tickets from "./tickets";

const sam = { id: "3", username: "sam" };
const max = { id: "4", username: "max" };

test("starts a private thread with the team, and closes it", async () => {
  const requests: TestRequest[] = [];
  const bot = testBot({
    modules: [tickets],
    onRequest(request) {
      if (!request.path.endsWith("/messages")) requests.push(request);
    },
  });

  const message = await bot.command("tickets", { team: { id: "2", name: "Support" } });
  const form = await message.click("Open a ticket", { as: sam });
  const reply = await form.submit({ subject: "Can't log in", details: "I forgot my password." });
  expect(reply.ephemeral).toBe(true);
  expect(reply.content).toStartWith("Your ticket is open: <#");

  const ticket = bot.messages[0]!;
  expect(ticket.content).toBe("<@&2>, <@3> needs help.\n>>> I forgot my password.");
  const closed = await ticket.click("Close", { as: max });
  expect(closed.content).toBe("Closed by <@4>.");

  expect(requests).toMatchObject([
    { method: "POST", body: { name: "Can't log in", type: ChannelType.PrivateThread } },
    { method: "PATCH", body: { archived: true, locked: true } },
  ]);
});
