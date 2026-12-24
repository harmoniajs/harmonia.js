import { command, defineModule, option } from "harmonia.js";
import { testBot, type TestReply } from "harmonia.js/testing";

export { expect, test } from "bun:test";
export type { TestUser } from "harmonia.js/testing";
export { default as feedback } from "../feedback.ts";

const ban = command({
  name: "ban",
  description: "Ban someone",
  options: { player: option.user("Who to ban") },
  run: () => "Banned.",
});

export const moderation = defineModule({ commands: [ban] });
export const bot = testBot({ modules: [moderation] });
export declare const reply: TestReply;
export const fakeDatabase = {};

declare global {
  namespace Cloudflare {
    interface Env {
      DB: object;
    }
  }
}
