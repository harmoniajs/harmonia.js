import { expect, test } from "bun:test";
import { Events } from "harmonia.js/http";
import { testBot } from "harmonia.js/http/testing";
import { authorized, deauthorized } from "./index";

test("logs when someone adds and removes the app", async () => {
  const messages: string[] = [];
  const bot = testBot({
    events: [authorized, deauthorized],
    logger: () => ({
      ...console,
      info: (_, message = "") => messages.push(message),
    }),
  });

  const user = { username: "sam" };
  await bot.event(Events.ApplicationAuthorized, { user });
  await bot.event(Events.ApplicationDeauthorized, { user });

  expect(messages).toEqual(["sam added the app to their account.", "sam removed the app."]);
});
