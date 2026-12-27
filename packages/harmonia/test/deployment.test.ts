import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { deployCommands, type DeployCommandsOptions } from "../src/deployment.js";
import { command, Harmonia, messageCommand, option } from "../src/index.js";
import { createMemoryStore } from "../src/stores/memory.js";

const refund = command({
  name: "refund",
  description: "Refund an order",
  options: { order: option.string("Order"), amount: option.number("Amount") },
  run: () => "Refunded.",
});

const empty = new Harmonia({ modules: [], state: createMemoryStore() });
const shop = new Harmonia({ modules: [{ commands: [refund] }], state: createMemoryStore() });

afterEach(() => mock.restore());

/** Deploys to a Discord that gives these answers, then accepts everything. */
function deploy(options: Partial<DeployCommandsOptions>, ...answers: Response[]) {
  const requests: Request[] = [];
  const deployed = deployCommands({
    app: shop,
    applicationId: "123",
    token: "secret",
    scope: "global",
    async fetch(url, init) {
      requests.push(new Request(url, init));
      return answers.shift() ?? Response.json([{ id: "456" }]);
    },
    ...options,
  });
  return { deployed, requests };
}

test("commands are published with the bot's token", async () => {
  const { deployed, requests } = deploy({});

  expect(await deployed).toMatchObject([{ id: "456" }]);
  expect(requests).toHaveLength(1);
  const [request] = requests;
  expect(request!.method).toBe("PUT");
  expect(request!.url).toBe("https://discord.com/api/v10/applications/123/commands");
  expect(request!.headers.get("Authorization")).toBe("Bot secret");
  expect(request!.headers.get("Content-Type")).toBe("application/json");
  expect(request!.headers.get("User-Agent")).toStartWith("DiscordBot (https://");
  expect(await request!.json()).toEqual(JSON.parse(JSON.stringify(shop.commandData())));
});

test("a server's commands are published only there", async () => {
  const { deployed, requests } = deploy({ scope: { guildId: "789" } });
  await deployed;

  expect(requests.map(({ url }) => url)).toEqual([
    "https://discord.com/api/v10/applications/123/guilds/789/commands",
  ]);
});

test("a command with `install` and `contexts` can be published to one server", async () => {
  const quote = messageCommand({
    name: "Quote",
    install: "user",
    contexts: ["guild", "privateChannel"],
    run: () => "Quoted.",
  });
  const app = new Harmonia({ modules: [{ commands: [quote] }], state: createMemoryStore() });
  const { deployed, requests } = deploy({ app, scope: { guildId: "789" } });
  await deployed;

  expect(await requests[0]!.json()).toMatchObject([{ name: "Quote" }]);
});

test("deleting every command has to be on purpose", async () => {
  const refused = deploy({ app: empty });
  await expect(refused.deployed).rejects.toThrow("allowEmpty: true");
  expect(refused.requests).toEqual([]);

  const allowed = deploy({ app: empty, allowEmpty: true });
  await allowed.deployed;
  expect(await allowed.requests[0]!.json()).toEqual([]);
});

test("a rejected command is named, with every reason", async () => {
  const invalid = (message: string) => ({ _errors: [{ code: "INVALID", message }] });
  const errors = {
    0: {
      name: invalid("Command name is invalid"),
      options: { 1: { description: invalid("Must be between 1 and 100 in length.") } },
    },
  };
  const { deployed } = deploy(
    {},
    Response.json({ code: 50035, message: "Invalid Form Body", errors }, { status: 400 }),
  );

  await expect(deployed).rejects.toThrow(
    [
      "Discord command deployment failed (400): Invalid Form Body",
      "refund.name: Command name is invalid",
      "refund.options.amount.description: Must be between 1 and 100 in length.",
    ].join("\n"),
  );
});

test("a rejection of the whole list has no command to name", async () => {
  const errors = { _errors: [{ code: "INVALID", message: "Too many commands" }] };
  const { deployed } = deploy(
    {},
    Response.json({ message: "Invalid Form Body", errors }, { status: 400 }),
  );

  await expect(deployed).rejects.toThrow("Invalid Form Body\nToo many commands");
});

test("a wrong token says so once", async () => {
  const { deployed } = deploy({}, Response.json({ message: "401: Unauthorized" }, { status: 401 }));

  await expect(deployed).rejects.toThrow(
    /^Discord command deployment failed \(401\): Unauthorized$/,
  );
});

test("an answer that isn't from Discord's API still gives its status", async () => {
  const { deployed } = deploy({}, new Response("<h1>Forbidden</h1>", { status: 403 }));

  await expect(deployed).rejects.toThrow(/^Discord command deployment failed \(403\)$/);
});

test("a deployment waits out a longer rate limit than a reply can", async () => {
  const waits: number[] = [];
  spyOn(Math, "random").mockReturnValue(0);
  spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, wait: number) => {
    waits.push(wait);
    queueMicrotask(run);
  }) as typeof setTimeout);
  const limited = (seconds: number) =>
    Response.json(
      { message: "You are being rate limited." },
      { status: 429, headers: { "Retry-After": String(seconds) } },
    );

  const minute = deploy({}, limited(60));
  await minute.deployed;
  expect(minute.requests).toHaveLength(2);
  expect(waits).toEqual([60_200]);

  const hour = deploy({}, limited(3600));
  await expect(hour.deployed).rejects.toThrow("(429): You are being rate limited.");
  expect(hour.requests).toHaveLength(1);
});
