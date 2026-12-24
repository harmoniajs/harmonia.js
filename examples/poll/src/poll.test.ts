import { expect, test } from "bun:test";
import { testBot } from "harmonia.js/testing";
import poll from "./poll";

async function askForLunch() {
  const bot = testBot({ modules: [poll] });
  const form = await bot.command("poll");
  return form.submit({ question: "Lunch?", first: "Pizza", second: "Sushi" });
}

test("counts everyone's vote", async () => {
  const message = await askForLunch();
  await Promise.all([
    message.click("Pizza", { as: { username: "sam" } }),
    message.click("Sushi", { as: { username: "alex" } }),
    message.click("Sushi", { as: { username: "kim" } }),
  ]);

  expect(message.content).toContain("Lunch?");
  expect(message.content).toContain("**Pizza** (1)\n▰▰▰▱▱▱▱▱▱▱");
  expect(message.content).toContain("**Sushi** (2)\n▰▰▰▰▰▰▰▱▱▱");
});

test("voting again changes your vote", async () => {
  const message = await askForLunch();
  await message.click("Pizza");
  await message.click("Sushi");

  expect(message.content).toContain("**Pizza** (0)");
  expect(message.content).toContain("**Sushi** (1)");
});
