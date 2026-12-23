// What any example can use without importing it.
import { option } from "harmonia.js";

export {
  Harmonia,
  allow,
  button,
  channelSelect,
  command,
  defineModule,
  deny,
  ephemeral,
  field,
  modal,
  option,
} from "harmonia.js";
export * as ui from "harmonia.js/ui";
export { deployCommands } from "harmonia.js/deployment";
export { createFileStore } from "harmonia.js/stores/file";
export { createMemoryStore } from "harmonia.js/stores/memory";
export { createRedisStore } from "harmonia.js/stores/redis";
export {
  Bold,
  File,
  Mention,
  Message,
  Section,
  Text,
  Thumbnail,
  durable,
  render,
  view,
} from "@harmonia.js/solid";
export { ChannelType } from "discord.js";
export { z } from "zod";

/** The command that a fragment, such as a lone `run`, is part of. */
export const example = {
  name: "example",
  description: "An example command",
  options: {
    text: option.string("Some text"),
    user: option.user("Someone"),
    amount: option.integer("How many"),
  },
  run: () => "Done.",
};
