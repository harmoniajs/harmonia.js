import { expect, mock, test } from "bun:test";
import { command, createHandler, defineModule, event, Events, task } from "../src/http.js";
import { testBot } from "../src/http/testing.js";
import { errorLog } from "./error-log.js";
import { publicKey, signed } from "./http-discord.js";

const timestamp = "2026-02-04T20:01:02.345678";
const data = { user: { id: "7", username: "sam" }, scopes: ["identify"] };
const authorized = { type: "APPLICATION_AUTHORIZED", timestamp, data };
const envelope = { version: 1, application_id: "123", type: 1 };
const delivery = (event: object) => signed(JSON.stringify({ ...envelope, event }));

test("one URL handles both pings, commands and webhook events without a bot token", async () => {
  const received: object[] = [];
  const installed = event({
    type: Events.ApplicationAuthorized,
    run({ data, timestamp, applicationId, env }) {
      received.push({ data, timestamp, applicationId, env });
    },
  });
  const env = { key: publicKey, transcribe: () => Promise.resolve("") };
  const app = createHandler({
    publicKey: (env) => env.key,
    commands: [command({ name: "hi", description: "Greet", run: () => "Hi!" })],
    events: [installed],
  });
  const send = async (payload: object) => app.fetch(await signed(JSON.stringify(payload)), env);
  const ping = await send({ ...envelope, type: 0 });
  expect(ping.status).toBe(204);
  expect(ping.body).toBeNull();
  expect(await (await send({ type: 1 })).json()).toEqual({ type: 1 });
  const reply = await send({
    ...envelope,
    type: 2,
    id: "1",
    token: "secret",
    data: { type: 1, name: "hi" },
  });
  expect(await reply.json()).toMatchObject({ type: 4, data: { content: "Hi!" } });
  expect(received).toBeEmpty();
  const response = await app.fetch(await delivery(authorized), env);
  expect(response.status).toBe(204);
  expect(response.body).toBeNull();
  expect(received).toEqual([{ data, timestamp, applicationId: "123", env }]);
  expect(app.commandData().map(({ name }) => name)).toEqual(["hi"]);
});

test("checks signatures before acknowledging the webhook ping or running a handler", async () => {
  const run = mock(() => {});
  const app = createHandler({
    publicKey,
    events: [event({ type: Events.ApplicationAuthorized, run })],
  });
  const valid = await delivery(authorized);
  for (const body of [{ type: 0 }, { ...envelope, event: { ...authorized, data: {} } }]) {
    const request = new Request(valid.url, {
      method: "POST",
      headers: valid.headers,
      body: JSON.stringify(body),
    });
    expect((await app.fetch(request)).status).toBe(401);
  }
  expect(run).not.toHaveBeenCalled();
});

test("acknowledges unhandled events but rejects malformed deliveries", async () => {
  const run = mock(() => {});
  const app = createHandler({
    publicKey,
    events: [event({ type: Events.ApplicationAuthorized, run })],
  });
  const unknown = await app.fetch(await delivery({ type: "A_NEW_EVENT", timestamp }));
  expect(unknown.status).toBe(204);
  expect(unknown.body).toBeNull();
  for (const body of [
    { type: 1, event: authorized },
    { ...envelope, event: null },
    { ...envelope, event: {} },
    { ...envelope, event: { ...authorized, timestamp: undefined } },
    { ...envelope, event: { ...authorized, data: undefined } },
    { ...envelope, event: { ...authorized, data: [] } },
    { ...envelope, version: 2, event: authorized },
  ]) {
    expect((await app.fetch(await signed(JSON.stringify(body)))).status).toBe(400);
  }
  expect(run).not.toHaveBeenCalled();
});

test("waits for the write, reports failure and accepts a retry", async () => {
  const { logged, logger } = errorLog();
  const names: string[] = [];
  const write = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  let attempts = 0;
  const store = event({
    type: "APPLICATION_AUTHORIZED",
    async run({ log }) {
      log.info("saving user");
      if (++attempts === 1) {
        started.resolve();
        await write.promise;
      }
    },
  });
  const app = createHandler({
    publicKey,
    modules: [defineModule({ name: "users", events: [store] })],
    logger(name) {
      names.push(name);
      return logger(name);
    },
    guards: [
      () => {
        throw new Error("interaction guard");
      },
    ],
    onError: () => "interaction error",
  });
  const first = app.fetch(await delivery(authorized), undefined, { waitUntil() {} });
  await started.promise;
  const failure = new Error("database down");
  write.reject(failure);
  const response = await first;
  expect(response.status).toBe(500);
  expect(response.body).toBeNull();
  expect(logged).toEqual([{ handler: authorized.type, error: failure }]);
  expect(names).toEqual(["users"]);
  expect((await app.fetch(await delivery(authorized))).status).toBe(204);
  expect(attempts).toBe(2);
});

test("ack() sends one empty 204 and keeps the Worker alive through a later failure", async () => {
  const { logged, logger } = errorLog();
  const sync = Promise.withResolvers<void>();
  const tasks: Promise<void>[] = [];
  const finished = mock(() => {});
  const installed = event({
    type: Events.ApplicationAuthorized,
    async run({ ack }) {
      ack();
      ack();
      await sync.promise;
    },
  });
  const app = createHandler({ publicKey, events: [installed], logger });
  const response = await app.fetch(await delivery(authorized), undefined, {
    waitUntil: (task) => tasks.push(task.then(finished)),
  });
  expect(response.status).toBe(204);
  expect(response.body).toBeNull();
  expect(tasks).toHaveLength(1);
  await new Promise(setImmediate);
  expect(finished).not.toHaveBeenCalled();

  const error = new Error("sync failed");
  sync.reject(error);
  await Promise.all(tasks);
  expect(finished).toHaveBeenCalledTimes(1);
  expect(logged).toEqual([{ handler: authorized.type, error }]);
});

test("rejects duplicate registrations across the handler and its modules", () => {
  const handler = event({ type: Events.ApplicationAuthorized, run() {} });
  expect(() =>
    createHandler({ publicKey, events: [handler], modules: [{ events: [handler] }] }),
  ).toThrow("Duplicate event: APPLICATION_AUTHORIZED");
});

test.each([false, true])("detach waits for a webhook handler (early ack: %s)", async (early) => {
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const order: string[] = [];
  const installed = event({
    type: Events.ApplicationAuthorized,
    async run({ ack }) {
      if (early) ack();
      started.resolve();
      await finish.promise;
      order.push("saved");
    },
  });
  const app = createHandler({ publicKey, events: [installed] });
  const response = app.fetch(await delivery(authorized));
  await started.promise;
  if (early) expect((await response).status).toBe(204);
  const stopped = app.detach().then(() => order.push("stopped"));
  await new Promise(setImmediate);
  finish.resolve();
  await Promise.all([stopped, response]);
  expect(order).toEqual(["saved", "stopped"]);
});

test("the test bot waits for API calls, messages and scheduled work after ack()", async () => {
  const requests: string[] = [];
  const bindings = { key: publicKey };
  const scheduled = mock(() => {});
  const remind = task({
    id: "remind",
    async run({ bot }) {
      await bot.send("5", "Reminder");
    },
  });
  const onInstall = event({
    type: Events.ApplicationAuthorized,
    async run({ ack, api, bot, data }) {
      await api.guilds.addRoleToMember("1", data.user.id, "3");
      ack();
      await bot.dm(data.user.id, `Welcome, ${data.user.username}!`);
      await remind.schedule({ in: "1h" });
    },
  });
  const bot = testBot({
    env: bindings,
    schedule: scheduled,
    modules: [{ events: [onInstall], tasks: [remind] }],
    onRequest({ path }) {
      requests.push(path);
    },
  });
  await bot.event(Events.ApplicationAuthorized, { user: { id: "7", username: "sam" } });
  expect(requests).toContain("/guilds/1/members/7/roles/3");
  expect(scheduled).toHaveBeenCalledWith(expect.any(String), expect.any(Number), bindings);
  expect(bot.messages.map(({ content }) => content)).toEqual(["Welcome, sam!"]);
  await bot.runTasks();
  expect(bot.messages[1]?.content).toBe("Reminder");
});

test("the test bot reports missing and failed handlers", async () => {
  const { logged, logger } = errorLog();
  const deleted = event({
    type: Events.LobbyMessageDelete,
    run({ data }) {
      throw new Error(`Unknown lobby: ${data.lobby_id}`);
    },
  });
  const bot = testBot({ events: [deleted], logger });
  await expect(bot.event(Events.EntitlementDelete, { id: "7" })).rejects.toThrow("Unknown event");
  await expect(bot.event("LOBBY_MESSAGE_DELETE", { lobby_id: "9" })).rejects.toThrow("HTTP 500");
  expect(logged[0]?.error.message).toBe("Unknown lobby: 9");
});

test("a throw right after ack() is logged without failing the delivery", async () => {
  const { logged, logger } = errorLog();
  const error = new Error("notification failed");
  const installed = event({
    type: Events.ApplicationAuthorized,
    run({ ack }) {
      ack();
      throw error;
    },
  });
  const bot = testBot({ events: [installed], logger });
  await bot.event(Events.ApplicationAuthorized, {});
  expect(logged).toEqual([{ handler: authorized.type, error }]);
});
