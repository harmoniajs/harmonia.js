import { expect, spyOn, test } from "bun:test";
import { testBot } from "harmonia.js/testing";
import dice from "./dice";

test("rolls the same die again", async () => {
  spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.99);
  const bot = testBot({ modules: [dice] });

  const message = await bot.command("roll", { sides: 20 });
  expect(message.content).toBe("🎲 You rolled 1");

  await message.click("Roll again");
  expect(message.content).toBe("🎲 You rolled 20");
});
