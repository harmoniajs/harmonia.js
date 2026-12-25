import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { publicKey, signed } from "./http-discord.js";

const guide = join(import.meta.dir, "../../../apps/docs/content/docs/stores/durable-objects.mdx");
const source = join(import.meta.dir, "../src");

const storeWorker = `
  import { verifyStateStore } from "${source}/stores/testing.ts";
  import { State as Documented, state } from "./state";

  // Alarms can run late, and an expired value must still read as null. An alarm on time would hide
  // that, so only "expired" gets one.
  export class State extends Documented {
    async alarm() {
      if (this.ctx.id.name === "expired") await super.alarm();
    }
  }

  export default {
    async fetch() {
      await state.set("kept", "value", null);
      // The check below takes over a second, so this alarm has run by the time it's done.
      await state.set("expired", "value", 5);
      await state.set("deleted", "value", null);
      await state.delete("deleted");
      await state.set("taken", "value", null);
      await state.take("taken");
      await state.set("cleared", "value", null);
      await state.compareAndSet("cleared", "value", null, null);
      return new Response(await verifyStateStore(state).then(() => "passed", String));
    },
  };
`;

const tasksApp = `
  import { exports } from "cloudflare:workers";
  import { command, createHandler, task } from "${source}/http.ts";
  import { state } from "./state";

  let failed = false;
  const remind = task({
    id: "remind",
    retry: ["1s"],
    async run() {
      if (failed) return state.set("reminded", "yes", null);
      failed = true;
      throw new Error("The first try fails");
    },
  });
  const reminder = command({
    name: "remind",
    description: "Get a reminder",
    run: () => remind.schedule({ in: "1s" }),
  });

  export default createHandler({
    publicKey: "${publicKey}",
    state,
    schedule: (id, deadline) => exports.Timer.getByName(id).start(id, deadline),
    commands: [reminder],
    tasks: [remind],
    logger: () => ({ debug() {}, info() {}, warn() {}, error() {} }),
  });
`;

const tasksWorker = `
  import app from "./app";
  import { state } from "./state";

  export { State } from "./state";
  export { Timer } from "./timer";
  export default {
    async fetch(request, env, ctx) {
      if (request.method === "POST") return app.fetch(request, env, ctx);
      return new Response((await state.get("reminded")) ?? "no");
    },
  };
`;

/** Starts a Worker with the guide's store and timer, so the guide is the only copy of them. */
async function start(files: Record<string, string>, durableObjects: string[]) {
  const markdown = await Bun.file(guide).text();
  const documented = (name: string) =>
    new RegExp(`\`\`\`ts title="src/${name}"\n([^]*?)\n\`\`\``).exec(markdown)?.[1] ?? "";
  const all = { "state.ts": documented("state.ts"), "timer.ts": documented("timer.ts"), ...files };
  const directory = await mkdtemp(join(tmpdir(), "harmonia-durable-objects-"));
  try {
    for (const [name, text] of Object.entries(all)) await Bun.write(join(directory, name), text);
    const { outputs } = await Bun.build({
      entrypoints: [join(directory, "worker.ts")],
      external: ["cloudflare:workers", "node:async_hooks"],
    });
    const contents = await outputs[0]!.text();
    const objects = durableObjects.map((name) => [
      name,
      { type: "durable-object", storage: "sqlite" } as const,
    ]);
    return new Miniflare({
      enableDevRegistry: false,
      unsafeInspectDurableObjects: true,
      workers: [
        {
          config: {
            name: "worker",
            compatibilityDate: "2026-12-01",
            exports: Object.fromEntries(objects),
            manifest: {
              mainModule: "worker.js",
              modules: { "worker.js": { type: "esm", contents } },
            },
          },
        },
      ],
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Whether a Durable Object keeps anything. */
async function isStored(miniflare: Miniflare, className: string, name: string) {
  const storage = await miniflare.unsafeGetDurableObjectStorage("worker", className, { name });
  // Where Durable Objects keep `storage.kv`. Deleting every key leaves the table behind.
  const tables = await storage.exec("SELECT name FROM sqlite_master WHERE name = '_cf_KV'");
  return tables.length > 0;
}

test("the Durable Objects guide's store works in workerd", async () => {
  const miniflare = await start({ "worker.ts": storeWorker }, ["State"]);
  try {
    // Bun's undici ignores the dispatcher that `dispatchFetch` needs.
    const response = await fetch(await miniflare.ready);
    expect(await response.text()).toBe("passed");

    const stored: string[] = [];
    for (const name of ["kept", "expired", "deleted", "taken", "cleared"])
      if (await isStored(miniflare, "State", name)) stored.push(name);
    // "kept" proves that the query can see a table at all.
    expect(stored).toEqual(["kept"]);
  } finally {
    await miniflare.dispose();
  }
});

test("the Durable Objects guide's alarm runs a task, and tries again", async () => {
  const files = { "app.ts": tasksApp, "worker.ts": tasksWorker };
  const miniflare = await start(files, ["State", "Timer"]);
  try {
    const url = await miniflare.ready;
    const interaction = {
      id: "1",
      application_id: "456",
      token: "token",
      type: 2,
      user: { id: "2" },
      data: { type: 1, name: "remind" },
    };
    const request = await signed(JSON.stringify(interaction));
    const response = await fetch(new Request(url.href, request));
    const { data }: any = await response.json();
    const key = `harmonia:task:${data.content}`;
    const stored = () =>
      Promise.all(["State", "Timer"].map((name) => isStored(miniflare, name, key)));
    const reminded = async () => (await fetch(url)).text();
    expect(await reminded()).toBe("no");
    expect(await stored()).toEqual([true, true]);

    for (let wait = 0; wait < 40 && (await reminded()) === "no"; wait++) await Bun.sleep(100);
    expect(await reminded()).toBe("yes");

    expect(await stored()).toEqual([false, false]);
  } finally {
    await miniflare.dispose();
  }
});
