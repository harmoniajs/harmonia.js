import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { command, createHandler } from "../src/http.js";
import { errorLog } from "./error-log.js";
import { publicKey, signed } from "./http-discord.js";

const down = () => new Response(null, { status: 503 });
const limited = (seconds: number) =>
  new Response(null, { status: 429, headers: { "Retry-After": String(seconds) } });

let waits: unknown[];
let random: number;

beforeEach(() => {
  waits = [];
  random = 0;
  spyOn(Math, "random").mockImplementation(() => random);
  spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, wait: number) => {
    waits.push(wait);
    queueMicrotask(run);
  }) as typeof setTimeout);
});

afterEach(() => mock.restore());

/** Runs a deferred command whose first requests to Discord get these answers. The rest succeed. */
async function transcribe(...answers: (() => Response)[]) {
  const { logged, logger } = errorLog();
  const sent: unknown[] = [];
  const tasks: Promise<void>[] = [];
  const transcript = command({
    name: "transcribe",
    description: "Transcribe a voice message",
    defer: true,
    run: () => "Hello!",
  });
  const app = createHandler({
    publicKey,
    logger,
    commands: [transcript],
    async fetch(_, init) {
      sent.push(JSON.parse(String(init.body)).content);
      return answers.shift()?.() ?? new Response();
    },
  });
  const data = { type: 1, name: "transcribe" };
  const body = { type: 2, id: "123", application_id: "456", token: "token", data };
  await app.fetch(await signed(JSON.stringify(body)), undefined, {
    waitUntil: (task) => tasks.push(task),
  });
  await Promise.all(tasks);
  return { sent, logged };
}

test("a reply is sent again after Discord is down", async () => {
  expect(await transcribe(down, down)).toEqual({
    sent: ["Hello!", "Hello!", "Hello!"],
    logged: [],
  });
  expect(waits).toEqual([200, 400]);
});

test("a reply is sent again if Discord can't be reached", async () => {
  const unreachable = () => {
    throw new Error("Network connection lost");
  };

  expect(await transcribe(unreachable)).toEqual({ sent: ["Hello!", "Hello!"], logged: [] });
});

test("a reply is sent again if Discord hasn't processed the deferral yet", async () => {
  const early = () => new Response(null, { status: 404 });

  expect(await transcribe(early)).toEqual({ sent: ["Hello!", "Hello!"], logged: [] });
});

test("a rate limited reply waits as long as Discord asks", async () => {
  expect(await transcribe(() => limited(2))).toEqual({ sent: ["Hello!", "Hello!"], logged: [] });
  expect(waits).toEqual([2200]);
});

test("a rate limit that outlasts a Worker isn't waited out", async () => {
  const { sent, logged } = await transcribe(() => limited(60));

  expect(waits).toEqual([]);
  expect(sent).toEqual(["Hello!", "Something went wrong."]);
  expect(logged[0]?.error.message).toBe("Discord reply edit failed (429)");
});

test("a reply that Discord rejects isn't sent again", async () => {
  const errors = { content: { _errors: [{ message: "Must be 2000 or fewer in length." }] } };
  const { sent, logged } = await transcribe(() =>
    Response.json({ message: "Invalid Form Body", errors }, { status: 400 }),
  );

  expect(sent.filter((content) => content === "Hello!")).toHaveLength(1);
  expect(logged[0]?.error.message).toBe(
    "Discord reply edit failed (400): Invalid Form Body\ncontent: Must be 2000 or fewer in length.",
  );
});

test("the waits vary, so that commands don't all try again together", async () => {
  random = 0.5;
  await transcribe(down, down);

  expect(waits).toEqual([250, 500]);
});

test("after four more attempts, the user is told that it failed", async () => {
  const { sent, logged } = await transcribe(down, down, down, down, down);

  expect(sent).toEqual([...Array(5).fill("Hello!"), "Something went wrong."]);
  expect(waits).toEqual([200, 400, 800, 1600]);
  expect(logged.map(({ error }) => error.message)).toEqual(["Discord reply edit failed (503)"]);
});

test("during an outage, telling the user doesn't start another round of retries", async () => {
  const { sent, logged } = await transcribe(...Array(100).fill(down));

  expect(sent).toEqual([...Array(5).fill("Hello!"), "Something went wrong."]);
  expect(logged).toHaveLength(2);
});
