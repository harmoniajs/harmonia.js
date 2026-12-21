import { expect, test } from "bun:test";
import {
  createHandler,
  ApplicationIntegrationType,
  InteractionContextType,
  ui,
} from "../src/http.js";
import { deployCommands } from "../src/deployment.js";
import { Harmonia, messageCommand } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
if (!("privateKey" in keys)) throw new Error("Expected an Ed25519 key pair");
const { privateKey } = keys;
const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
const endpoint = "https://example.com/interactions";
const timestamp = () => String(Math.floor(Date.now() / 1000));

async function signed(body: string, time = timestamp()) {
  const signature = await crypto.subtle.sign(
    "Ed25519",
    privateKey,
    new TextEncoder().encode(time + body),
  );
  return new Request(endpoint, {
    method: "POST",
    body,
    headers: {
      "X-Signature-Ed25519": Buffer.from(signature).toString("hex"),
      "X-Signature-Timestamp": time,
    },
  });
}

function command<Data extends { type: number; name: string }>(data: Data) {
  return signed(
    JSON.stringify({ type: 2, id: "123", application_id: "456", token: "secret", data }),
  );
}

const message = {
  type: 3,
  name: "Transcribe",
  target_id: "789",
  resolved: { messages: { "789": { attachments: [{ content_type: "audio/ogg" }] } } },
};
const sync = {
  waitUntil() {
    throw new Error("Unexpected background task");
  },
};

test("verifies the raw signed body before parsing or answering PING", async () => {
  const app = createHandler({ publicKey, commands: [] });
  const send = (request: Request) => app.fetch(request, undefined, sync);
  const body = '{ "type": 1 }';
  const ping = await signed(body);
  const modified = new Request(endpoint, {
    method: "POST",
    headers: ping.headers,
    body: '{"type":1}',
  });
  expect((await send(modified)).status).toBe(401);
  expect((await send(await signed(body, "1"))).status).toBe(401);
  expect((await send(new Request(endpoint, { method: "POST" }))).status).toBe(401);
  expect((await send(new Request(endpoint))).status).toBe(405);
  expect((await send(await signed("{"))).status).toBe(400);
  expect(await (await send(ping)).json()).toEqual({ type: 1 });
});

test("acknowledges privately before inference and edits the original without changing visibility", async () => {
  const inference = Promise.withResolvers<string>();
  const tasks: Promise<void>[] = [];
  const edits: Request[] = [];
  const app = createHandler<{ key: string; transcribe: (mime?: string) => Promise<string> }>({
    publicKey: (env) => env.key,
    commands: [
      {
        commandKind: "message",
        name: "Transcribe",
        ephemeral: true,
        defer: true,
        run: ({ target, env }) => env.transcribe(target.attachments[0]?.content_type),
      },
    ],
    async fetch(url, init) {
      edits.push(new Request(url, init));
      return new Response();
    },
  });
  const response = await app.fetch(
    await command(message),
    {
      key: publicKey,
      transcribe(mime) {
        expect(mime).toBe("audio/ogg");
        return inference.promise;
      },
    },
    { waitUntil: (task) => tasks.push(task) },
  );
  expect(await response.json()).toEqual({ type: 5, data: { flags: 64 } });
  expect(edits).toHaveLength(0);
  inference.resolve("@everyone hello");
  await Promise.all(tasks);
  expect(edits).toHaveLength(1);
  expect(edits[0]?.method).toBe("PATCH");
  expect(edits[0]?.url).toBe("https://discord.com/api/v10/webhooks/456/secret/messages/@original");
  expect(await edits[0]?.json()).toEqual({
    content: "@everyone hello",
    allowed_mentions: { parse: [] },
  });
});

test("retries a raced edit and keeps long transcript follow-ups private", async () => {
  const tasks: Promise<void>[] = [];
  const requests: Request[] = [];
  const prefix = "A".repeat(1999);
  const app = createHandler({
    publicKey,
    commands: [
      {
        commandKind: "message",
        name: "Transcribe",
        defer: true,
        ephemeral: true,
        run: () => prefix + "🎧 end",
      },
    ],
    async fetch(url, init) {
      requests.push(new Request(url, init));
      return new Response(null, { status: requests.length === 1 ? 404 : 200 });
    },
  });
  await app.fetch(await command(message), undefined, { waitUntil: (task) => tasks.push(task) });
  await Promise.all(tasks);
  expect(requests.map((request) => request.method)).toEqual(["PATCH", "PATCH", "POST"]);
  expect(await requests[1]?.json()).toEqual({ content: prefix, allowed_mentions: { parse: [] } });
  expect(await requests[2]?.json()).toEqual({
    content: "🎧 end",
    flags: 64,
    allowed_mentions: { parse: [] },
  });
});

test("sends Components V2 replies as one message with the flag set", async () => {
  const tasks: Promise<void>[] = [];
  const requests: Request[] = [];
  // Longer than a content chunk, so a V2 reply must not be split.
  const reply = ui.message(
    ui.container({ accentColor: "#5865f2" }, "A".repeat(2500), ui.divider()),
  );
  const app = createHandler({
    publicKey,
    commands: [
      {
        commandKind: "message",
        name: "Transcribe",
        defer: true,
        ephemeral: true,
        run: () => reply,
      },
      { commandKind: "message", name: "Details", ephemeral: true, run: () => reply },
    ],
    async fetch(url, init) {
      requests.push(new Request(url, init));
      return new Response();
    },
  });
  const deferred = await app.fetch(await command(message), undefined, {
    waitUntil: (task) => tasks.push(task),
  });
  expect(await deferred.json()).toEqual({ type: 5, data: { flags: 64 } });
  await Promise.all(tasks);
  expect(requests.map((request) => request.method)).toEqual(["PATCH"]);
  expect(await requests[0]?.json()).toEqual({
    components: reply.components,
    flags: 32768,
    allowed_mentions: { parse: [] },
  });

  const immediate = await app.fetch(
    await command({ ...message, name: "Details" }),
    undefined,
    sync,
  );
  expect(await immediate.json()).toEqual({
    type: 4,
    data: { components: reply.components, flags: 32768 | 64, allowed_mentions: { parse: [] } },
  });
});

test("routes by kind and name, resolving only the selected target", async () => {
  const app = createHandler({
    publicKey,
    commands: [
      { commandKind: "user", name: "inspect", run: ({ target }) => target.username },
      {
        commandKind: "slash",
        name: "inspect",
        description: "Inspect",
        run: ({ options }) => options[0]?.name ?? "none",
      },
    ],
  });
  const send = async <Data extends { type: number; name: string }>(data: Data) =>
    (await app.fetch(await command(data), undefined, sync)).json();
  expect(
    await send({
      type: 2,
      name: "inspect",
      target_id: "2",
      resolved: { users: { "2": { username: "Alex" } } },
    }),
  ).toMatchObject({ type: 4, data: { content: "Alex" } });
  expect(await send({ type: 1, name: "inspect", options: [{ name: "color" }] })).toMatchObject({
    type: 4,
    data: { content: "color" },
  });
  expect(await send({ type: 2, name: "inspect", target_id: "missing" })).toMatchObject({
    type: 4,
    data: { flags: 64 },
  });
  expect(await send(message)).toMatchObject({ type: 4, data: { flags: 64 } });
});

test("reports oversized immediate replies and returns a private fallback", async () => {
  const errors: unknown[] = [];
  const app = createHandler({
    publicKey,
    commands: [{ commandKind: "message", name: "Transcribe", run: () => "A".repeat(2001) }],
    onError: ({ error }) => errors.push(error),
  });
  const response = await app.fetch(await command(message), undefined, sync);
  expect(await response.json()).toMatchObject({ type: 4, data: { flags: 64 } });
  expect(errors[0]).toBeInstanceOf(RangeError);
});

test("keeps immediate failures private even for public commands", async () => {
  const notices: string[] = [];
  const app = createHandler({
    publicKey,
    commands: [
      {
        commandKind: "message",
        name: "Transcribe",
        run() {
          throw new Error("private detail");
        },
      },
    ],
    onError: ({ interactionId }) => notices.push(interactionId),
  });
  const response = await app.fetch(await command(message), undefined, sync);
  expect(await response.json()).toMatchObject({
    type: 4,
    data: { flags: 64, content: "The command could not be completed." },
  });
  expect(notices).toEqual(["123"]);
});

test("reports deferred errors without exposing exception details in the reply", async () => {
  const errors: string[] = [];
  const tasks: Promise<void>[] = [];
  const bodies: string[] = [];
  const app = createHandler({
    publicKey,
    commands: [
      {
        commandKind: "message",
        name: "Transcribe",
        defer: true,
        run() {
          throw new Error("private detail");
        },
      },
    ],
    onError: ({ error }) => errors.push(String(error)),
    async fetch(_, init) {
      bodies.push(String(init.body));
      return new Response(null, { status: 500 });
    },
  });
  await app.fetch(await command(message), undefined, { waitUntil: (task) => tasks.push(task) });
  await Promise.all(tasks);
  expect(errors).toEqual(["Error: private detail", "Error: Discord reply edit failed (500)"]);
  expect(bodies[0]).toContain("could not be completed");
  expect(bodies[0]).not.toContain("private detail");
});

test("shares command registration and global deployment with the gateway", async () => {
  const route = {
    name: "Transcribe",
    integrationTypes: [ApplicationIntegrationType.UserInstall],
    contexts: [
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel,
    ],
    run: () => "ok",
  };
  const http = createHandler({ publicKey, commands: [{ ...route, commandKind: "message" }] });
  const gateway = new Harmonia({
    modules: [{ commands: [messageCommand(route)] }],
    state: createMemoryStore(),
  });
  expect(http.commandData()).toEqual(gateway.commandData());
  expect(http.commandData()).toEqual([
    { name: route.name, type: 3, integration_types: [1], contexts: [0, 1, 2] },
  ]);
  expect(() =>
    createHandler({
      publicKey,
      commands: [
        { ...route, commandKind: "message" },
        { ...route, commandKind: "message" },
      ],
    }),
  ).toThrow("Duplicate application command");
  const calls: string[] = [];
  const config = {
    app: http,
    applicationId: "456",
    token: "token",
    rest: {
      async put(path: string) {
        calls.push(path);
        return [];
      },
    },
  };
  await expect(deployCommands({ ...config, scope: { guildId: "123" } })).rejects.toThrow("global");
  await deployCommands({ ...config, scope: "global" });
  expect(calls).toEqual(["/applications/456/commands"]);
});
