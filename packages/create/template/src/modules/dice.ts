import { button, command, defineModule, option } from "harmonia.js";
import * as ui from "harmonia.js/ui";
import { z } from "zod";

const throwDie = (sides: number) => `🎲 You rolled ${1 + Math.floor(Math.random() * sides)}`;

const roll = command({
  name: "roll",
  description: "Roll a die",
  options: { sides: option.integer("How many sides", { minValue: 2, maxValue: 100 }) },
  async run({ options: { sides }, make }) {
    const button = await make(rollAgain, { label: "Roll again", state: { sides } });
    return { content: throwDie(sides), components: [ui.row(button)] };
  },
});

// Remembers the sides, even if the bot restarts.
const rollAgain = button({
  id: "roll-again",
  state: z.object({ sides: z.number() }),
  update: true,
  run: ({ state }) => throwDie(state.sides),
});

export default defineModule({ name: "dice", commands: [roll], components: [rollAgain] });
