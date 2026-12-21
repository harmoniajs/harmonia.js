import { expect, test } from "bun:test";
import { ApplicationIntegrationType, InteractionContextType } from "discord-api-types/v10";
import {
  allow,
  command as slashCommand,
  createHandler,
  deny,
  ephemeral,
  guard,
  messageCommand,
  userCommand,
  type MessageContext,
} from "../src/http.js";
import * as ui from "../src/ui.js";
import { deployCommands } from "../src/deployment.js";
import { Harmonia, messageCommand as gatewayMessageCommand } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

interface TestEnv {
  key: string;
  transcribe(mime?: string): Promise<string>;
}

declare module "../src/http.js" {
  interface Register {
    env: TestEnv;
  }
}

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
const env: TestEnv = {
  key: "",
  transcribe: () => Promise.reject(new Error("Unexpected transcription")),
};
const sync = {
  waitUntil() {
    throw new Error("Unexpected background task");
  },
};

test("verifies the raw signed body before parsing or answering PING", async () => {
  const app = createHandler({ publicKey, commands: [] });
  const send = (request: Request) => app.fetch(request, env, sync);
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
  const app = createHandler({
    publicKey: (env) => env.key,
    commands: [
      messageCommand({
        name: "Transcribe",
        ephemeral: true,
        defer: true,
        run: ({ target, env }) => env.transcribe(target.attachments[0]?.content_type),
      }),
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
      messageCommand({
        name: "Transcribe",
        defer: true,
        ephemeral: true,
        run: () => prefix + "🎧 end",
      }),
    ],
    async fetch(url, init) {
      requests.push(new Request(url, init));
      return new Response(null, { status: requests.length === 1 ? 404 : 200 });
    },
  });
  await app.fetch(await command(message), env, { waitUntil: (task) => tasks.push(task) });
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
  const reply = ui.message(
    ui.container({ accentColor: "#5865f2" }, "A".repeat(2500), ui.divider()),
  );
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({ name: "Transcribe", defer: true, ephemeral: true, run: () => reply }),
      messageCommand({ name: "Details", ephemeral: true, run: () => reply }),
    ],
    async fetch(url, init) {
      requests.push(new Request(url, init));
      return new Response();
    },
  });
  const deferred = await app.fetch(await command(message), env, {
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

  const immediate = await app.fetch(await command({ ...message, name: "Details" }), env, sync);
  expect(await immediate.json()).toEqual({
    type: 4,
    data: { components: reply.components, flags: 32768 | 64, allowed_mentions: { parse: [] } },
  });
});

test("routes by kind and name, resolving only the selected target", async () => {
  const app = createHandler({
    publicKey,
    commands: [
      userCommand({ name: "inspect", run: ({ target }) => target.username }),
      slashCommand({
        name: "inspect",
        description: "Inspect",
        run: ({ options }) => options[0]?.name ?? "none",
      }),
    ],
  });
  const send = async <Data extends { type: number; name: string }>(data: Data) =>
    (await app.fetch(await command(data), env, sync)).json();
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

test("denies in a guard before acknowledging, privately when the reply is ephemeral", async () => {
  const runs: string[] = [];
  const pdfOnly = guard.message(({ target }) =>
    target.attachments.some((file) => file.content_type === "application/pdf")
      ? allow()
      : deny(ephemeral("Pick a PDF.")),
  );
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({
        name: "Transcribe",
        defer: true,
        guards: [pdfOnly],
        run() {
          runs.push("Transcribe");
          return "ok";
        },
      }),
      messageCommand({ name: "Public", guards: [() => deny("Not here.")], run: () => "ok" }),
    ],
  });
  const send = async (name: string) =>
    (await app.fetch(await command({ ...message, name }), env, sync)).json();
  expect(await send("Transcribe")).toEqual({
    type: 4,
    data: { content: "Pick a PDF.", allowed_mentions: { parse: [] }, flags: 64 },
  });
  expect(await send("Public")).toEqual({
    type: 4,
    data: { content: "Not here.", allowed_mentions: { parse: [] } },
  });
  expect(runs).toEqual([]);
});

test("passes every guard's extension to run", async () => {
  const audio = guard.message(({ target }) => {
    const file = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
    return file ? allow({ file }) : deny("Pick a voice message.");
  });
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({
        name: "Transcribe",
        guards: [audio, ({ target }) => allow({ attachments: target.attachments.length })],
        run: ({ file, attachments }) => `${file.content_type} of ${attachments}`,
      }),
    ],
  });
  const response = await app.fetch(await command(message), env, sync);
  expect(await response.json()).toMatchObject({ type: 4, data: { content: "audio/ogg of 1" } });
});

test("runs chained guards in order and merges their values", async () => {
  const audio = guard.message(({ target }) => {
    const file = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
    return file ? allow({ file }) : deny("Pick a voice message.");
  });
  const smallAudio = audio.and(({ file }) =>
    file.size < 10 ? allow({ small: true }) : deny(ephemeral("Too large.")),
  );
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({
        name: "Transcribe",
        guards: [smallAudio],
        run: ({ file, small }) => `${file.filename} ${small}`,
      }),
    ],
  });
  const send = async (attachment: { content_type: string; size: number }) => {
    const resolved = { messages: { "789": { attachments: [{ filename: "a", ...attachment }] } } };
    return (await app.fetch(await command({ ...message, resolved }), env, sync)).json();
  };
  expect(await send({ content_type: "audio/ogg", size: 5 })).toMatchObject({
    data: { content: "a true" },
  });
  expect(await send({ content_type: "audio/ogg", size: 50 })).toMatchObject({
    data: { content: "Too large.", flags: 64 },
  });
  expect(await send({ content_type: "image/png", size: 5 })).toMatchObject({
    data: { content: "Pick a voice message." },
  });
});

test("replies with the command's onError and still reports the error", async () => {
  const errors: string[] = [];
  const tasks: Promise<void>[] = [];
  const bodies: string[] = [];
  const fail = () => {
    throw new Error("private detail");
  };
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({ name: "Run", run: fail, onError: ({ error }) => `Retry: ${error}` }),
      messageCommand({ name: "Guard", guards: [fail], run: () => "ok", onError: () => "Guarded" }),
      messageCommand({ name: "Deferred", defer: true, run: fail, onError: () => "Later" }),
      messageCommand({ name: "Broken", run: fail, onError: fail }),
    ],
    onError: ({ command, error }) => errors.push(`${command}: ${error}`),
    async fetch(_, init) {
      bodies.push(String(init.body));
      return new Response();
    },
  });
  const send = async (name: string) =>
    (
      await app.fetch(await command({ ...message, name }), env, {
        waitUntil: (task) => tasks.push(task),
      })
    ).json();
  expect(await send("Run")).toEqual({
    type: 4,
    data: { content: "Retry: Error: private detail", allowed_mentions: { parse: [] } },
  });
  expect(await send("Guard")).toMatchObject({ type: 4, data: { content: "Guarded" } });
  expect(await send("Deferred")).toEqual({ type: 5, data: {} });
  await Promise.all(tasks);
  expect(JSON.parse(bodies[0] ?? "")).toMatchObject({ content: "Later" });
  expect(await send("Broken")).toMatchObject({
    type: 4,
    data: { content: "The command could not be completed.", flags: 64 },
  });
  expect(errors).toEqual([
    "Run: Error: private detail",
    "Guard: Error: private detail",
    "Deferred: Error: private detail",
    "Broken: Error: private detail",
    "Broken: Error: private detail",
  ]);
});

test("wraps thrown values that aren't errors before onError sees them", async () => {
  const reported: Error[] = [];
  const handled: Error[] = [];
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({
        name: "Transcribe",
        guards: [
          () => {
            throw "quota exceeded";
          },
        ],
        run: () => "unreachable",
        onError({ error }) {
          handled.push(error);
          return error.message;
        },
      }),
      messageCommand({
        name: "Object",
        run() {
          throw { code: 429 };
        },
      }),
    ],
    onError: ({ error }) => reported.push(error),
  });
  const response = await app.fetch(await command(message), env, sync);
  expect(await response.json()).toMatchObject({ data: { content: "quota exceeded" } });
  await app.fetch(await command({ ...message, name: "Object" }), env, sync);
  expect(handled[0]).toBe(reported[0]);
  expect(reported[0]).toMatchObject({ message: "quota exceeded", cause: "quota exceeded" });
  expect(reported[1]).toMatchObject({ cause: { code: 429 } });
  expect(reported[1]).toBeInstanceOf(Error);
});

test("reports oversized immediate replies and returns a private fallback", async () => {
  const errors: unknown[] = [];
  const app = createHandler({
    publicKey,
    commands: [messageCommand({ name: "Transcribe", run: () => "A".repeat(2001) })],
    onError: ({ error }) => errors.push(error),
  });
  const response = await app.fetch(await command(message), env, sync);
  expect(await response.json()).toMatchObject({ type: 4, data: { flags: 64 } });
  expect(errors[0]).toBeInstanceOf(RangeError);
});

test("keeps immediate failures private even for public commands", async () => {
  const notices: string[] = [];
  const app = createHandler({
    publicKey,
    commands: [
      messageCommand({
        name: "Transcribe",
        run() {
          throw new Error("private detail");
        },
      }),
    ],
    onError: ({ interactionId }) => notices.push(interactionId),
  });
  const response = await app.fetch(await command(message), env, sync);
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
      messageCommand({
        name: "Transcribe",
        defer: true,
        run() {
          throw new Error("private detail");
        },
      }),
    ],
    onError: ({ error }) => errors.push(String(error)),
    async fetch(_, init) {
      bodies.push(String(init.body));
      return new Response(null, { status: 500 });
    },
  });
  await app.fetch(await command(message), env, { waitUntil: (task) => tasks.push(task) });
  await Promise.all(tasks);
  expect(errors).toEqual(["Error: private detail", "Error: Discord reply edit failed (500)"]);
  expect(bodies[0]).toContain("could not be completed");
  expect(bodies[0]).not.toContain("private detail");
});

test("derives integration types and contexts from install", () => {
  const app = createHandler({
    publicKey,
    install: "user",
    commands: [
      messageCommand({ name: "Everywhere", run: () => "" }),
      messageCommand({ name: "Servers", contexts: ["guild"], run: () => "" }),
      userCommand({ name: "Server app", install: "guild", run: () => "" }),
      slashCommand({
        name: "both",
        description: "Both",
        install: ["guild", "user"],
        run: () => "",
      }),
    ],
  });
  expect(app.commandData()).toEqual([
    { name: "Everywhere", type: 3, integration_types: [1], contexts: [0, 1, 2] },
    { name: "Servers", type: 3, integration_types: [1], contexts: [0] },
    { name: "Server app", type: 2, integration_types: [0] },
    {
      name: "both",
      type: 1,
      description: "Both",
      options: [],
      integration_types: [0, 1],
      contexts: [0, 1, 2],
    },
  ]);
  const plain = createHandler({
    publicKey,
    commands: [messageCommand({ name: "Plain", run: () => "" })],
  });
  expect(plain.commandData()).toEqual([{ name: "Plain", type: 3 }]);
});

test("shares command registration and global deployment with the gateway", async () => {
  const http = createHandler({
    publicKey,
    commands: [messageCommand({ name: "Transcribe", install: "user", run: () => "ok" })],
  });
  const gateway = new Harmonia({
    modules: [
      {
        commands: [
          gatewayMessageCommand({
            name: "Transcribe",
            integrationTypes: [ApplicationIntegrationType.UserInstall],
            contexts: [
              InteractionContextType.Guild,
              InteractionContextType.BotDM,
              InteractionContextType.PrivateChannel,
            ],
            run: () => "ok",
          }),
        ],
      },
    ],
    state: createMemoryStore(),
  });
  expect(http.commandData()).toEqual(gateway.commandData());
  const duplicate = messageCommand({ name: "Transcribe", run: () => "ok" });
  expect(() => createHandler({ publicKey, commands: [duplicate, duplicate] })).toThrow(
    "Duplicate application command",
  );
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

test("types guard extensions, targets and the registered env", () => {
  const audio = guard.message(({ target }) => {
    const file = target.attachments[0];
    return file ? allow({ file }) : deny("none");
  });
  const fromUser = guard.user(({ target }) => allow({ name: target.username }));
  const fromInteraction = guard(({ interaction }) => allow({ interactionId: interaction.id }));
  messageCommand({
    name: "Typed",
    guards: [audio, ({ target }) => allow({ pinned: target.pinned })],
    run({ env, file, pinned, target }) {
      const url: string = file.url;
      const flag: boolean = pinned;
      // @ts-expect-error a message target has no username
      const username: string = target.username;
      // @ts-expect-error only registered env fields exist
      const missing: string = env.missing;
      return `${url} ${flag} ${env.key} ${username} ${missing}`;
    },
  });
  messageCommand({
    name: "Untyped",
    guards: [audio],
    // @ts-expect-error no guard adds `missing`
    run: ({ missing }) => String(missing),
  });
  messageCommand({
    name: "Mismatch",
    // @ts-expect-error this guard needs a user target
    guards: [fromUser],
    run: () => "",
  });
  userCommand({ name: "Matches", guards: [fromUser], run: ({ name }) => name });
  messageCommand({
    name: "Any kind",
    guards: [fromInteraction],
    run: ({ interactionId }) => interactionId,
  });
  // @ts-expect-error a guard for any command has no target
  guard(({ target }: MessageContext) => allow({ id: target.id }));
  const chained = audio.and(({ file, target }) =>
    allow({ label: `${file.filename}:${target.id}` }),
  );
  messageCommand({
    name: "Chained",
    guards: [chained],
    run: ({ file, label }) => `${file.url} ${label}`,
  });
  // @ts-expect-error a chained check only sees fields added before it
  audio.and(({ later }) => allow({ later }));
});
