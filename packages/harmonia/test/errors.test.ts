import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { Events, type Client, type InteractionReplyOptions } from "discord.js";
import { Harmonia, defineModule, messageCommand } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

test("passes thrown values that aren't errors to boundaries as one Error", async () => {
  const seen: Error[] = [];
  const app = new Harmonia({
    state: createMemoryStore(),
    modules: [
      defineModule({
        commands: [
          messageCommand({
            name: "Transcribe",
            run() {
              throw "quota exceeded";
            },
            onError({ error }) {
              seen.push(error);
            },
          }),
        ],
        onError({ error }) {
          seen.push(error);
          return error.message;
        },
      }),
    ],
  });
  const emitter = new EventEmitter();
  // SAFETY: Harmonia attaches only EventEmitter listeners for this command.
  const detach = await app.attach(emitter as Client);
  const replied = Promise.withResolvers<InteractionReplyOptions>();
  emitter.emit(Events.InteractionCreate, {
    id: "1",
    user: { id: "2" },
    commandName: "Transcribe",
    deferred: false,
    replied: false,
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => true,
    isMessageComponent: () => false,
    isRepliable: () => true,
    reply: async (data: InteractionReplyOptions) => replied.resolve(data),
  });
  expect((await replied.promise).content).toBe("quota exceeded");
  await detach();
  expect(seen).toHaveLength(2);
  expect(seen[0]).toBe(seen[1]);
  expect(seen[0]).toMatchObject({ message: "quota exceeded", cause: "quota exceeded" });
});
