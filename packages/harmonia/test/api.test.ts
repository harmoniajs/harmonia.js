import { describe, expect, test } from "bun:test";
import { z } from "zod";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { BotContext } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { testBot, type TestRequest } from "../src/testing.js";
import { errorLog } from "./error-log.js";

// The HTTP versions take the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

const about = { name: "vip", description: "Give someone the VIP role" };
const roles = "/guilds/1/members/2/roles";

describe.each(runtimes)("over $runtime", ({ allow, command, guard, option, testBot }) => {
  /** Runs a command, and returns its reply and the bot's other requests. */
  async function use(settings: object, onRequest: (request: TestRequest) => unknown = () => {}) {
    const requests: TestRequest[] = [];
    const vip = command({ ...about, run: () => "Done.", ...settings });
    const bot = testBot({
      modules: [{ commands: [vip] }],
      logger: errorLog().logger,
      onRequest(request) {
        requests.push(request);
        return onRequest(request);
      },
    });
    return { bot, requests, reply: await bot.command("vip") };
  }

  test("a handler can do anything in Discord", async () => {
    const { reply, requests } = await use(
      {
        async run({ api }: BotContext) {
          await api.guilds.addRoleToMember("1", "2", "3", { reason: "Bought VIP" });
          await api.channels.addMessageReaction("5", "6", "🎉");
          const [member] = await api.guilds.getMembers("1", { limit: 1 });
          return `Welcome, ${member?.user.username}!`;
        },
      },
      ({ method }) => (method === "GET" ? [{ user: { username: "sam" } }] : undefined),
    );
    expect(reply.content).toBe("Welcome, sam!");
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PUT ${roles}/3`,
      "PUT /channels/5/messages/6/reactions/🎉/@me",
      "GET /guilds/1/members?limit=1",
    ]);
  });

  test("so can a guard, and whatever handles its error", async () => {
    const { reply, requests } = await use({
      guards: [
        guard(async ({ api }) => {
          await api.guilds.removeRoleFromMember("1", "2", "3");
          return allow();
        }),
      ],
      run() {
        throw new Error("Out of roles");
      },
      async onError({ api, error }: BotContext & { error: Error }) {
        await api.channels.showTyping("5");
        return error.message;
      },
    });
    expect(reply.content).toBe("Out of roles");
    expect(requests).toMatchObject([
      { method: "DELETE", path: `${roles}/3` },
      { method: "POST", path: "/channels/5/typing" },
    ]);
  });

  test("so can autocomplete", async () => {
    const channel = command({
      ...about,
      options: { channel: option.string("Where") },
      autocomplete: {
        channel: async ({ api }) =>
          (await api.guilds.getChannels("1")).map(({ id, name }) => ({ name, value: id })),
      },
      run: () => "Done.",
    });
    const bot = testBot({
      modules: [{ commands: [channel] }],
      onRequest: () => [{ id: "5", name: "general" }],
    });
    expect(await bot.autocomplete("vip", { channel: "gen" })).toEqual([
      { name: "general", value: "5" },
    ]);
  });

  test("any other request works through `api.rest`", async () => {
    const { requests } = await use({
      async run({ api: { rest } }: BotContext) {
        const query = new URLSearchParams({ limit: "5" });
        const files = [{ name: "cat.png", data: new Uint8Array([1, 2]) }];
        await rest.post("/brand/new", { body: { name: "Order 12" }, files, query });
        return "Done.";
      },
    });
    expect(requests).toEqual([
      { method: "POST", path: "/brand/new?limit=5", body: { name: "Order 12" } },
    ]);
  });

  test("an ID that isn't one never reaches Discord", async () => {
    const errors: string[] = [];
    const { requests } = await use({
      async run({ api }: BotContext) {
        for (const id of [undefined, "", ".."] as string[])
          await api.guilds.unbanUser("1", id).catch(({ message }) => errors.push(message));
        return "Done.";
      },
    });
    expect(errors).toEqual(["undefined isn't an ID", `"" isn't an ID`, `".." isn't an ID`]);
    expect(requests).toEqual([]);
  });
});

test("a task and other code can use it on Discord.js", async () => {
  const requests: string[] = [];
  const expire = gateway.task({
    id: "expire",
    state: z.object({ user: z.string() }),
    run: ({ api, state }) => api.guilds.removeRoleFromMember("1", state.user, "3"),
  });
  const vip = gateway.command({
    ...about,
    run: () => expire.schedule({ in: "30d", state: { user: "2" } }),
  });
  const bot = testBot({
    modules: [{ commands: [vip], tasks: [expire] }],
    onRequest: ({ method, path }) => void requests.push(`${method} ${path}`),
  });
  expect(() => bot.app.api).toThrow("Attach Harmonia before using `bot` or `api`");
  await bot.command("vip");
  await bot.runTasks();
  await bot.app.api.guilds.addRoleToMember("1", "2", "3");
  expect(requests).toEqual([`DELETE ${roles}/3`, `PUT ${roles}/3`]);
  await bot.stop();
  expect(() => bot.app.api).toThrow("Attach Harmonia before using `bot` or `api`");
});

test("a task and other code can use it over HTTP", async () => {
  const requests: string[] = [];
  const expire = http.task({
    id: "expire",
    state: z.object({ user: z.string() }),
    run: ({ api, state }) => api.guilds.removeRoleFromMember("1", state.user, "3"),
  });
  const vip = http.command({
    ...about,
    run: ({ schedule }) => schedule(expire, { in: "30d", state: { user: "2" } }),
  });
  const bot = httpBot({
    commands: [vip],
    tasks: [expire],
    onRequest: ({ method, path }) => void requests.push(`${method} ${path}`),
  });
  await bot.command("vip");
  await bot.runTasks();
  await bot.app.api().guilds.addRoleToMember("1", "2", "3");
  expect(requests).toEqual([`DELETE ${roles}/3`, `PUT ${roles}/3`]);
});

test("over HTTP, a request that a test doesn't answer says so", async () => {
  const { logged, logger } = errorLog();
  const run = async ({ api }: http.BotContext) => {
    await api.channels.showTyping("5");
    return "Done.";
  };
  await httpBot({ commands: [http.command({ ...about, run })], logger }).command("vip");
  expect(logged[0]!.error.message).toBe(
    "Discord POST /channels/5/typing failed (400): Answer it with `onRequest` in testBot()",
  );
});

test("over HTTP, a test can refuse a request", async () => {
  const run = ({ api }: http.BotContext) => api.guilds.banUser("1", "2").then(() => "Banned.");
  const bot = httpBot({
    commands: [http.command({ ...about, run, onError: ({ error }) => JSON.stringify(error) })],
    logger: errorLog().logger,
    onRequest() {
      throw Object.assign(new Error("Missing Permissions"), { code: 50013 });
    },
  });
  expect(JSON.parse((await bot.command("vip")).content)).toMatchObject({ code: 50013 });
});

describe("requests over HTTP", () => {
  /** Creates an `api` whose requests get these answers. */
  function connect(...answers: (Response | Error)[]) {
    const requests: Request[] = [];
    const { api } = http.createHandler({
      publicKey: "",
      token: ({ key }) => key,
      state: createMemoryStore(),
      async fetch(url, init) {
        requests.push(new Request(url, init));
        const answer = answers.shift() ?? new Response(null, { status: 204 });
        if (answer instanceof Error) throw answer;
        return answer;
      },
    });
    return { api: api({ key: "secret" } as http.HttpEnv), requests };
  }

  test("have the bot's token and a reason for the audit log", async () => {
    const { api, requests } = connect();
    const { signal } = new AbortController();
    await api.guilds.banUser("1", "2", {}, { reason: "Spam 🙃", signal });
    const [request] = requests as [Request];
    const { headers } = request;
    expect(request.method).toBe("PUT");
    expect(request.url).toBe("https://discord.com/api/v10/guilds/1/bans/2");
    expect(headers.get("Authorization")).toBe("Bot secret");
    expect(headers.get("X-Audit-Log-Reason")).toBe("Spam%20%F0%9F%99%83");
    expect(headers.get("User-Agent")).toStartWith("DiscordBot (");
    expect(await request.json()).toEqual({});
  });

  test("leave out the token where Discord doesn't need it", async () => {
    const { api, requests } = connect();
    await api.webhooks.execute("1", "webhook-token", { content: "Hi!", wait: true });
    expect(requests[0]!.url).toEndWith("/webhooks/1/webhook-token?wait=true");
    expect(requests[0]!.headers.get("Authorization")).toBeNull();
  });

  test("upload files", async () => {
    const { api, requests } = connect();
    const file = { name: "cat.png", data: new Uint8Array([1, 2]), contentType: "image/png" };
    await api.channels.createMessage("5", { content: "Meow", files: [file] });
    await api.guilds.createSticker("1", { name: "Cat", description: "", tags: "cat", file });

    const message = await requests[0]!.formData();
    expect(JSON.parse(String(message.get("payload_json")))).toEqual({ content: "Meow" });
    const image = message.get("files[0]") as File;
    expect(image).toMatchObject({ name: "cat.png", type: "image/png", size: 2 });
    // Discord wants these in fields of their own.
    const sticker = await requests[1]!.formData();
    expect(sticker.get("name")).toBe("Cat");
    expect(sticker.get("file")).toMatchObject({ name: "cat.png" });
  });

  test("return JSON, an image or nothing", async () => {
    const image = new Response(new Uint8Array([1, 2]), {
      headers: { "Content-Type": "image/png" },
    });
    const { api } = connect(Response.json({ id: "1" }), image);
    expect(await api.guilds.get("1")).toMatchObject({ id: "1" });
    expect(await api.guilds.getWidgetImage("1")).toHaveProperty("byteLength", 2);
    expect(await api.guilds.unbanUser("1", "2")).toBeUndefined();
  });

  test("try again if Discord is down", async () => {
    const down = new Response(null, { status: 503 });
    const { api, requests } = connect(down, new Error("Connection lost"), Response.json([]));
    expect(await api.guilds.getChannels("1")).toEqual([]);
    expect(requests).toHaveLength(3);
  });

  test("fail with Discord's reason and code", async () => {
    const { api, requests } = connect(
      Response.json({ code: 50013, message: "Missing Permissions" }, { status: 403 }),
    );
    const banning = api.guilds.banUser("1", "2");
    await expect(banning).rejects.toMatchObject({
      message: "Discord PUT /guilds/1/bans/2 failed (403): Missing Permissions",
      code: 50013,
    });
    expect(requests).toHaveLength(1);
  });

  test("keep a webhook's token out of the error", async () => {
    const unknown = Response.json({ code: 10015, message: "Unknown Webhook" }, { status: 404 });
    const { api } = connect(unknown);
    await expect(api.webhooks.execute("1", "webhook-token", { content: "Hi!" })).rejects.toThrow(
      "Discord POST /webhooks/1/... failed (404): Unknown Webhook",
    );
  });

  test("stop when they're cancelled", async () => {
    const { api, requests } = connect(new Error("Cancelled"));
    const signal = AbortSignal.abort();
    await expect(api.guilds.get("1", {}, { signal })).rejects.toThrow("Cancelled");
    expect(requests).toHaveLength(1);
  });

  test("need a token", async () => {
    const { api } = http.createHandler({ publicKey: "" });
    await expect(api().guilds.get("1")).rejects.toThrow(
      "Set `token` in createHandler to use `bot` or `api`",
    );
  });
});
