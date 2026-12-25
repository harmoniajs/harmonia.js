import { createHandler, type HttpConfig, type HttpEnv, type HttpHandler } from "../http.js";
import { taskId } from "../internal/saved-tasks.js";
import {
  createTestDiscord,
  readRequest,
  unanswered,
  type BotResponse,
} from "../internal/test-discord.js";
import { createTestServer } from "../internal/test-server.js";
import { onlyFor } from "../internal/translations.js";
import { toError } from "../internal/values.js";
import { createMemoryStore } from "../stores/memory.js";
import { createTestBot, type TestBot, type TestBotOptions } from "../test-bot.js";

export type {
  TestAttachment,
  TestBot,
  TestChannel,
  TestClick,
  TestFields,
  TestMessage,
  TestReply,
  TestRequest,
  TestRole,
  TestSender,
  TestUser,
  TestValue,
  TestValues,
} from "../test-bot.js";

/** Options for {@link testBot}. */
export interface TestBotConfig extends Omit<HttpConfig, "publicKey" | "fetch">, TestBotOptions {
  /** The `env` that handlers receive. It only needs what they read. */
  readonly env?: Partial<HttpEnv>;
}

/**
 * Creates a bot in a simulated Discord, to test commands and components without a token.
 *
 * @param config - The modules to test, and anything else from `createHandler()` that matters.
 * Everything is saved in memory unless you set `state`.
 * @returns The bot. Its methods do what a user can do in Discord.
 *
 * @example
 * ```ts
 * test("greets people", async () => {
 *   const bot = testBot({ modules: [greetings] });
 *   const reply = await bot.command("greet", { name: "Sam" });
 *   expect(reply.content).toBe("Hello, Sam!");
 * });
 * ```
 */
export function testBot({
  env = {},
  state = createMemoryStore(),
  schedule,
  locale,
  i18n,
  onRequest,
  ...config
}: TestBotConfig): TestBot<HttpHandler> {
  const server = createTestServer(locale);
  const discord = createTestDiscord(server, onRequest);
  let signer: ReturnType<typeof createSigner> | undefined;
  let publicKey = "";
  /** What the app wants to be woken up for. */
  const scheduled = new Set<string>();
  const app = createHandler({
    token: "token",
    ...config,
    i18n: i18n && onlyFor([config, ...(config.modules ?? [])], i18n),
    schedule(id, deadline, env) {
      scheduled.add(id);
      return schedule?.(id, deadline, env);
    },
    state,
    publicKey: () => publicKey,
    async fetch(url, init) {
      try {
        const response = await discord.request(readRequest(url, init));
        return response ?? refuse(unanswered);
      } catch (cause) {
        // If this threw, the bot would think that it can't reach Discord, and try again.
        const { message, code } = toError(cause) as Error & { code?: unknown };
        return refuse(message, code);
      }
    },
  });

  return createTestBot(server, discord, {
    app,
    async deliver(interaction, token) {
      const keys = await (signer ??= createSigner());
      publicKey = keys.publicKey;
      const tasks: Promise<void>[] = [];
      const response = await app.fetch(await keys.sign(interaction), env as HttpEnv, {
        waitUntil: (task) => tasks.push(task),
      });
      // With 202, the bot sent its answer in a request of its own.
      if (response.status !== 202) discord.answer(token, (await response.json()) as BotResponse);
      await Promise.all(tasks);
    },
    async runTasks() {
      const tasks = [...scheduled].filter(taskId);
      scheduled.clear();
      for (const id of tasks) await app.wake(env as HttpEnv, id);
    },
    stop: () => app.detach(),
  });
}

/** Signs requests like Discord does. */
async function createSigner() {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  if (!("privateKey" in keys)) throw new Error("Expected an Ed25519 key pair");
  const { privateKey } = keys;
  const publicKey = hex(await crypto.subtle.exportKey("raw", keys.publicKey));

  async function sign(body: string) {
    const time = String(Math.floor(Date.now() / 1000));
    const data = new TextEncoder().encode(time + body);
    const signature = hex(await crypto.subtle.sign("Ed25519", privateKey, data));
    const headers = { "X-Signature-Ed25519": signature, "X-Signature-Timestamp": time };
    return new Request("https://example.com", { method: "POST", body, headers });
  }

  return { publicKey, sign };
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

const refuse = (message: string, code?: unknown) =>
  Response.json({ message, code }, { status: 400 });
